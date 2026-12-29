package store

import (
	"context"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"
)

var (
	ErrInvalidSessionName = errors.New("session name must be between 1 and 80 characters")
	ErrSessionNameExists  = errors.New("a session with that name already exists")
	ErrLastSession        = errors.New("the final session cannot be destroyed")
	ErrSettingsConflict   = errors.New("user settings have changed since they were loaded")
)

type Session struct {
	ID           string `json:"id"`
	UserID       string `json:"userId"`
	Name         string `json:"name"`
	CreatedAt    string `json:"createdAt"`
	UpdatedAt    string `json:"updatedAt"`
	LastOpenedAt string `json:"lastOpenedAt"`
}

type UserSettings struct {
	Revision                 string  `json:"revision"`
	NextRevision             string  `json:"nextRevision,omitempty"`
	AlternateRevision        string  `json:"alternateRevision,omitempty"`
	UserID                   string  `json:"userId"`
	DefaultPaneFontSize      int     `json:"defaultPaneFontSize"`
	InterfaceFontSize        int     `json:"interfaceFontSize"`
	DefaultTheme             string  `json:"defaultTheme"`
	ThemeID                  string  `json:"themeId"`
	DeskbarButtonEnabled     bool    `json:"deskbarButtonEnabled"`
	TerminalWheelSensitivity float64 `json:"terminalWheelSensitivity"`
	OLEDWindowBorderSize     int     `json:"oledWindowBorderSize"`
	TerminalTERM             string  `json:"terminalTerm"`
	TerminalFont             string  `json:"terminalFont"`
	TerminalRowSpacing       string  `json:"terminalRowSpacing"`
	TerminalColorMode        string  `json:"terminalColorMode"`
	OlderMacMode             bool    `json:"olderMacMode"`
	// Off rather than on, so a save from a page that predates the setting
	// leaves it on.
	TerminalShellIntegrationOff bool `json:"terminalShellIntegrationOff"`
	// Phones show their own display settings; the fields above serve
	// desktops and iPads. A save without them keeps the phones' as they are.
	Phone *DisplaySettings `json:"phone,omitempty"`
}

// DisplaySettings are the settings that suit one kind of screen. What fits
// a desktop, such as a hidden Deskbar button, can leave a phone stuck.
type DisplaySettings struct {
	DefaultPaneFontSize      int     `json:"defaultPaneFontSize"`
	InterfaceFontSize        int     `json:"interfaceFontSize"`
	DefaultTheme             string  `json:"defaultTheme"`
	ThemeID                  string  `json:"themeId"`
	DeskbarButtonEnabled     bool    `json:"deskbarButtonEnabled"`
	TerminalWheelSensitivity float64 `json:"terminalWheelSensitivity"`
	OLEDWindowBorderSize     int     `json:"oledWindowBorderSize"`
	TerminalFont             string  `json:"terminalFont"`
	TerminalRowSpacing       string  `json:"terminalRowSpacing"`
	TerminalColorMode        string  `json:"terminalColorMode"`
}

func (d *DisplaySettings) normalize() {
	d.DefaultPaneFontSize = normalizeDefaultPaneFontSize(d.DefaultPaneFontSize)
	d.InterfaceFontSize = normalizeInterfaceFontSize(d.InterfaceFontSize)
	d.DefaultTheme = normalizeThemeID(d.DefaultTheme)
	d.ThemeID = normalizeThemeID(d.ThemeID)
	d.TerminalWheelSensitivity = normalizeWheelSensitivity(d.TerminalWheelSensitivity)
	d.OLEDWindowBorderSize = normalizeOLEDWindowBorderSize(d.OLEDWindowBorderSize)
	d.TerminalFont = NormalizeTerminalFont(d.TerminalFont)
	d.TerminalRowSpacing = NormalizeTerminalRowSpacing(d.TerminalRowSpacing)
	d.TerminalColorMode = NormalizeTerminalColorMode(d.TerminalColorMode)
}

// decodePhoneSettings reads the stored phone settings. Phones start from the
// defaults rather than a desktop's choices.
func decodePhoneSettings(stored string) *DisplaySettings {
	phone := &DisplaySettings{DeskbarButtonEnabled: true}
	if stored != "" {
		if err := json.Unmarshal([]byte(stored), phone); err != nil {
			phone = &DisplaySettings{DeskbarButtonEnabled: true}
		}
	}
	phone.normalize()
	return phone
}

const defaultWheelSensitivity = 1.5
const defaultOLEDWindowBorderSize = 10
const DefaultTerminalTERM = "xterm-256color"
const DefaultTerminalFont = "departure-mono"
const DefaultTerminalRowSpacing = "tight"
const DefaultTerminalColorMode = "dark"
const DefaultInterfaceFontSize = 14

func normalizeInterfaceFontSize(value int) int {
	if value < 10 || value > 18 {
		return DefaultInterfaceFontSize
	}
	return value
}

func normalizeWheelSensitivity(value float64) float64 {
	if value < 0.25 || value > 4 {
		return defaultWheelSensitivity
	}
	return value
}

func normalizeOLEDWindowBorderSize(value int) int {
	if value < 1 || value > 20 {
		return defaultOLEDWindowBorderSize
	}
	return value
}

// NormalizeTerminalTERM accepts conventional terminfo names while excluding
// whitespace, control characters, and shell syntax from the persisted value.
func NormalizeTerminalTERM(value string) string {
	value = strings.TrimSpace(value)
	if value == "" || len(value) > 64 {
		return DefaultTerminalTERM
	}
	for index, char := range value {
		isAlphaNumeric := char >= 'a' && char <= 'z' || char >= 'A' && char <= 'Z' || char >= '0' && char <= '9'
		if index == 0 && !isAlphaNumeric {
			return DefaultTerminalTERM
		}
		if !isAlphaNumeric && char != '-' && char != '_' && char != '.' && char != '+' {
			return DefaultTerminalTERM
		}
	}
	return value
}

func NormalizeTerminalFont(value string) string {
	switch value {
	case "jetbrains-mono", "fira-code", "ibm-plex-mono", "commit-mono", "departure-mono",
		"spleen", "ibm-vga-8x16", "dotmatrix-mono", "pixel-operator-mono", "scientifica", "cozette",
		"hack", "cascadia-code", "iosevka", "victor-mono", "inconsolata":
		return value
	default:
		return DefaultTerminalFont
	}
}

func NormalizeTerminalRowSpacing(value string) string {
	if value == "comfortable" {
		return value
	}
	return DefaultTerminalRowSpacing
}

func NormalizeTerminalColorMode(value string) string {
	switch value {
	case "dark", "light":
		return value
	default:
		return DefaultTerminalColorMode
	}
}

func normalizeSessionName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > 80 {
		return "", ErrInvalidSessionName
	}
	return name, nil
}

func (s *Store) EnsureUserDefaultSession(ctx context.Context, userID string) (*Session, error) {
	if userID == "" {
		userID = DefaultWorkspaceID
	}
	sessions, err := s.ListSessions(ctx, userID)
	if err != nil {
		return nil, err
	}
	if len(sessions) > 0 {
		return &sessions[0], nil
	}
	return s.CreateSession(ctx, userID, "Default")
}

func (s *Store) ListSessions(ctx context.Context, userID string) ([]Session, error) {
	if userID == "" {
		userID = DefaultWorkspaceID
	}
	rows, err := s.db.QueryContext(ctx, `
SELECT id, owner_id, name, created_at, updated_at, last_opened_at
FROM workspaces
WHERE owner_id = ?
ORDER BY last_opened_at DESC, created_at ASC`, userID)
	if err != nil {
		return nil, fmt.Errorf("list sessions: %w", err)
	}
	defer rows.Close()

	sessions := []Session{}
	for rows.Next() {
		var session Session
		if err := rows.Scan(&session.ID, &session.UserID, &session.Name, &session.CreatedAt, &session.UpdatedAt, &session.LastOpenedAt); err != nil {
			return nil, fmt.Errorf("scan session: %w", err)
		}
		sessions = append(sessions, session)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate sessions: %w", err)
	}
	return sessions, nil
}

func (s *Store) CreateSession(ctx context.Context, userID, name string) (*Session, error) {
	if userID == "" {
		userID = DefaultWorkspaceID
	}
	name, err := normalizeSessionName(name)
	if err != nil {
		return nil, err
	}
	var exists int
	err = s.db.QueryRowContext(ctx, `SELECT 1 FROM workspaces WHERE owner_id = ? AND name = ? COLLATE NOCASE`, userID, name).Scan(&exists)
	if err == nil {
		return nil, ErrSessionNameExists
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, fmt.Errorf("check session name: %w", err)
	}

	settings, err := s.LoadUserSettings(ctx, userID)
	if err != nil {
		return nil, err
	}

	// New sessions start with the same wallpaper as the user's most recently
	// used session, the same way they already inherit the font size and
	// theme, so switching to a fresh session doesn't lose the background.
	var sourceSessionID string
	var sourceBackgroundMode string
	if existing, err := s.ListSessions(ctx, userID); err == nil && len(existing) > 0 {
		sourceSessionID = existing[0].ID
		sourceBackgroundMode, _ = s.workspaceBackgroundMode(ctx, sourceSessionID)
	}

	now := nowText()
	ws := &Workspace{
		ID:                  NewID("session"),
		OwnerID:             userID,
		Name:                name,
		Layout:              []byte(`{"panes":[]}`),
		Panes:               []Pane{},
		BackgroundMode:      "fill",
		DefaultPaneFontSize: settings.DefaultPaneFontSize,
		DefaultTheme:        settings.DefaultTheme,
		ThemeID:             settings.ThemeID,
		LastOpenedAt:        now,
	}
	if sourceBackgroundMode != "" {
		ws.BackgroundMode = sourceBackgroundMode
	}
	if err := s.SaveWorkspace(ctx, ws); err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "unique constraint") {
			return nil, ErrSessionNameExists
		}
		return nil, err
	}
	if sourceSessionID != "" {
		if bg, err := s.LoadWorkspaceBackground(ctx, sourceSessionID); err == nil {
			if _, err := s.SaveWorkspaceBackground(ctx, ws.ID, bg.MimeType, bg.Image); err != nil {
				return nil, fmt.Errorf("copy session background: %w", err)
			}
		} else if !errors.Is(err, sql.ErrNoRows) {
			return nil, fmt.Errorf("load source session background: %w", err)
		}
	}
	return &Session{ID: ws.ID, UserID: userID, Name: name, CreatedAt: now, UpdatedAt: now, LastOpenedAt: now}, nil
}

func (s *Store) workspaceBackgroundMode(ctx context.Context, workspaceID string) (string, error) {
	var mode string
	err := s.db.QueryRowContext(ctx, `SELECT background_mode FROM workspaces WHERE id = ?`, workspaceID).Scan(&mode)
	if err != nil {
		return "", err
	}
	return normalizeBackgroundMode(mode), nil
}

func (s *Store) RenameSession(ctx context.Context, userID, sessionID, name string) (*Session, error) {
	name, err := normalizeSessionName(name)
	if err != nil {
		return nil, err
	}
	var exists int
	err = s.db.QueryRowContext(ctx, `SELECT 1 FROM workspaces WHERE owner_id = ? AND id <> ? AND name = ? COLLATE NOCASE`, userID, sessionID, name).Scan(&exists)
	if err == nil {
		return nil, ErrSessionNameExists
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, fmt.Errorf("check session name: %w", err)
	}
	now := nowText()
	result, err := s.db.ExecContext(ctx, `UPDATE workspaces SET name = ?, updated_at = ? WHERE id = ? AND owner_id = ?`, name, now, sessionID, userID)
	if err != nil {
		return nil, fmt.Errorf("rename session: %w", err)
	}
	if rows, _ := result.RowsAffected(); rows == 0 {
		return nil, sql.ErrNoRows
	}
	return s.Session(ctx, userID, sessionID)
}

func (s *Store) ActivateSession(ctx context.Context, userID, sessionID string) error {
	result, err := s.db.ExecContext(ctx, `UPDATE workspaces SET last_opened_at = ? WHERE id = ? AND owner_id = ?`, nowText(), sessionID, userID)
	if err != nil {
		return fmt.Errorf("activate session: %w", err)
	}
	if rows, _ := result.RowsAffected(); rows == 0 {
		return sql.ErrNoRows
	}
	return nil
}

func (s *Store) Session(ctx context.Context, userID, sessionID string) (*Session, error) {
	var session Session
	err := s.db.QueryRowContext(ctx, `
SELECT id, owner_id, name, created_at, updated_at, last_opened_at
FROM workspaces
WHERE id = ? AND owner_id = ?`, sessionID, userID).Scan(
		&session.ID, &session.UserID, &session.Name, &session.CreatedAt, &session.UpdatedAt, &session.LastOpenedAt)
	if err != nil {
		return nil, err
	}
	return &session, nil
}

func (s *Store) SessionOwner(ctx context.Context, sessionID string) (string, error) {
	var ownerID string
	if err := s.db.QueryRowContext(ctx, `SELECT owner_id FROM workspaces WHERE id = ?`, sessionID).Scan(&ownerID); err != nil {
		return "", err
	}
	return ownerID, nil
}

func (s *Store) DeleteSession(ctx context.Context, userID, sessionID string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin delete session: %w", err)
	}
	defer tx.Rollback()

	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM workspaces WHERE owner_id = ?`, userID).Scan(&count); err != nil {
		return fmt.Errorf("count sessions: %w", err)
	}
	if count <= 1 {
		return ErrLastSession
	}
	result, err := tx.ExecContext(ctx, `DELETE FROM workspaces WHERE id = ? AND owner_id = ?`, sessionID, userID)
	if err != nil {
		return fmt.Errorf("delete session: %w", err)
	}
	if rows, _ := result.RowsAffected(); rows == 0 {
		return sql.ErrNoRows
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit delete session: %w", err)
	}
	return nil
}

func (s *Store) LoadUserSettings(ctx context.Context, userID string) (*UserSettings, error) {
	if userID == "" {
		userID = DefaultWorkspaceID
	}
	var settings UserSettings
	var phoneSettings string
	err := s.db.QueryRowContext(ctx, `
SELECT user_id, default_pane_font_size, default_theme, theme_id, deskbar_button_enabled,
       terminal_wheel_sensitivity, oled_window_border_size,
       terminal_term, terminal_font, terminal_row_spacing, terminal_color_mode, older_mac_mode,
       terminal_shell_integration_off, phone_settings, revision, interface_font_size
FROM user_settings
WHERE user_id = ?`, userID).Scan(
		&settings.UserID, &settings.DefaultPaneFontSize, &settings.DefaultTheme,
		&settings.ThemeID, &settings.DeskbarButtonEnabled,
		&settings.TerminalWheelSensitivity,
		&settings.OLEDWindowBorderSize, &settings.TerminalTERM, &settings.TerminalFont,
		&settings.TerminalRowSpacing,
		&settings.TerminalColorMode, &settings.OlderMacMode, &settings.TerminalShellIntegrationOff, &phoneSettings, &settings.Revision, &settings.InterfaceFontSize)
	if errors.Is(err, sql.ErrNoRows) {
		now := nowText()
		if _, err := s.db.ExecContext(ctx, `
INSERT OR IGNORE INTO user_settings (
  user_id, default_pane_font_size, default_theme, theme_id,
  deskbar_button_enabled, terminal_wheel_sensitivity,
  oled_window_border_size, terminal_term, terminal_font,
  terminal_row_spacing, terminal_color_mode, older_mac_mode, created_at, updated_at, revision,
  interface_font_size
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, userID, defaultPaneFontSize, defaultThemeID, defaultThemeID, true, defaultWheelSensitivity, defaultOLEDWindowBorderSize, DefaultTerminalTERM, DefaultTerminalFont, DefaultTerminalRowSpacing, DefaultTerminalColorMode, false, now, now, newID(), DefaultInterfaceFontSize); err != nil {
			return nil, fmt.Errorf("create user settings: %w", err)
		}
		return s.LoadUserSettings(ctx, userID)
	}
	if err != nil {
		return nil, fmt.Errorf("load user settings: %w", err)
	}
	settings.DefaultPaneFontSize = normalizeDefaultPaneFontSize(settings.DefaultPaneFontSize)
	settings.InterfaceFontSize = normalizeInterfaceFontSize(settings.InterfaceFontSize)
	settings.DefaultTheme = normalizeThemeID(settings.DefaultTheme)
	settings.ThemeID = normalizeThemeID(settings.ThemeID)
	settings.TerminalWheelSensitivity = normalizeWheelSensitivity(settings.TerminalWheelSensitivity)
	settings.OLEDWindowBorderSize = normalizeOLEDWindowBorderSize(settings.OLEDWindowBorderSize)
	settings.TerminalTERM = NormalizeTerminalTERM(settings.TerminalTERM)
	settings.TerminalFont = NormalizeTerminalFont(settings.TerminalFont)
	settings.TerminalRowSpacing = NormalizeTerminalRowSpacing(settings.TerminalRowSpacing)
	settings.TerminalColorMode = NormalizeTerminalColorMode(settings.TerminalColorMode)
	settings.Phone = decodePhoneSettings(phoneSettings)
	return &settings, nil
}

func (s *Store) SaveUserSettings(ctx context.Context, settings *UserSettings) error {
	if settings == nil {
		return errors.New("user settings are required")
	}
	if settings.UserID == "" {
		settings.UserID = DefaultWorkspaceID
	}
	nextRevision := settings.NextRevision
	if nextRevision == "" {
		nextRevision = newID()
	} else if decoded, err := hex.DecodeString(nextRevision); err != nil || len(decoded) != 16 || nextRevision == settings.Revision || nextRevision == settings.AlternateRevision {
		return errors.New("invalid next settings revision")
	}
	if settings.AlternateRevision != "" {
		if decoded, err := hex.DecodeString(settings.AlternateRevision); err != nil || len(decoded) != 16 || settings.Revision == "" {
			return errors.New("invalid alternate settings revision")
		}
	}
	settings.DefaultPaneFontSize = normalizeDefaultPaneFontSize(settings.DefaultPaneFontSize)
	settings.InterfaceFontSize = normalizeInterfaceFontSize(settings.InterfaceFontSize)
	settings.DefaultTheme = normalizeThemeID(settings.DefaultTheme)
	settings.ThemeID = normalizeThemeID(settings.ThemeID)
	settings.TerminalWheelSensitivity = normalizeWheelSensitivity(settings.TerminalWheelSensitivity)
	settings.OLEDWindowBorderSize = normalizeOLEDWindowBorderSize(settings.OLEDWindowBorderSize)
	settings.TerminalTERM = NormalizeTerminalTERM(settings.TerminalTERM)
	settings.TerminalFont = NormalizeTerminalFont(settings.TerminalFont)
	settings.TerminalRowSpacing = NormalizeTerminalRowSpacing(settings.TerminalRowSpacing)
	settings.TerminalColorMode = NormalizeTerminalColorMode(settings.TerminalColorMode)
	phoneSettings := ""
	if settings.Phone != nil {
		settings.Phone.normalize()
		encoded, err := json.Marshal(settings.Phone)
		if err != nil {
			return fmt.Errorf("encode phone settings: %w", err)
		}
		phoneSettings = string(encoded)
	}
	now := nowText()
	result, err := s.db.ExecContext(ctx, `
INSERT INTO user_settings (
  user_id, default_pane_font_size, default_theme, theme_id,
  deskbar_button_enabled, terminal_wheel_sensitivity,
  oled_window_border_size, terminal_term, terminal_font,
  terminal_row_spacing, terminal_color_mode, older_mac_mode, terminal_shell_integration_off,
  phone_settings, created_at, updated_at, revision, interface_font_size
)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(user_id) DO UPDATE SET
  default_pane_font_size = excluded.default_pane_font_size,
  interface_font_size = excluded.interface_font_size,
  default_theme = excluded.default_theme,
  theme_id = excluded.theme_id,
  deskbar_button_enabled = excluded.deskbar_button_enabled,
  terminal_wheel_sensitivity = excluded.terminal_wheel_sensitivity,
  oled_window_border_size = excluded.oled_window_border_size,
  terminal_term = excluded.terminal_term,
  terminal_font = excluded.terminal_font,
  terminal_row_spacing = excluded.terminal_row_spacing,
  terminal_color_mode = excluded.terminal_color_mode,
  older_mac_mode = excluded.older_mac_mode,
  terminal_shell_integration_off = excluded.terminal_shell_integration_off,
  phone_settings = CASE excluded.phone_settings WHEN '' THEN user_settings.phone_settings ELSE excluded.phone_settings END,
  updated_at = excluded.updated_at,
  revision = excluded.revision
WHERE ? = '' OR user_settings.revision = ? OR (user_settings.revision = ? AND ? <> '')`, settings.UserID, settings.DefaultPaneFontSize,
		settings.DefaultTheme, settings.ThemeID, settings.DeskbarButtonEnabled,
		settings.TerminalWheelSensitivity,
		settings.OLEDWindowBorderSize, settings.TerminalTERM, settings.TerminalFont,
		settings.TerminalRowSpacing,
		settings.TerminalColorMode, settings.OlderMacMode, settings.TerminalShellIntegrationOff, phoneSettings, now, now, nextRevision, settings.InterfaceFontSize,
		settings.Revision, settings.Revision, settings.AlternateRevision, settings.AlternateRevision)
	if err != nil {
		return fmt.Errorf("save user settings: %w", err)
	}
	changed, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("check settings save: %w", err)
	}
	if changed == 0 {
		return ErrSettingsConflict
	}
	settings.Revision = nextRevision
	settings.NextRevision = ""
	settings.AlternateRevision = ""
	return nil
}

// MoveUserData gives one user's workspaces, settings, shortcuts and snippets
// to another, as when sign-in starts or stops and the person at the keyboard
// becomes a different user. It does nothing, and reports false, when the
// recipient already has workspaces of its own.
func (s *Store) MoveUserData(ctx context.Context, from, to string) (bool, error) {
	if from == to {
		return false, nil
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, fmt.Errorf("begin move user data: %w", err)
	}
	defer tx.Rollback()
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM workspaces WHERE owner_id = ?`, to).Scan(&count); err != nil {
		return false, fmt.Errorf("count sessions: %w", err)
	}
	if count > 0 {
		return false, nil
	}
	if _, err := tx.ExecContext(ctx, `UPDATE workspaces SET owner_id = ? WHERE owner_id = ?`, to, from); err != nil {
		return false, fmt.Errorf("move sessions: %w", err)
	}
	// The recipient's rows, if any, were made by reads and never used.
	for _, table := range []string{"user_settings", "user_shortcuts", "user_snippets"} {
		if _, err := tx.ExecContext(ctx, `DELETE FROM `+table+` WHERE user_id = ? AND EXISTS (SELECT 1 FROM `+table+` WHERE user_id = ?)`, to, from); err != nil {
			return false, fmt.Errorf("move %s: %w", table, err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE `+table+` SET user_id = ? WHERE user_id = ?`, to, from); err != nil {
			return false, fmt.Errorf("move %s: %w", table, err)
		}
	}
	if err := tx.Commit(); err != nil {
		return false, fmt.Errorf("commit move user data: %w", err)
	}
	return true, nil
}
