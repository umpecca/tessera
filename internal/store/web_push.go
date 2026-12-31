package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
)

// PushKeys creates one VAPID identity per database on first use.
func (s *Store) PushKeys(ctx context.Context) (private, public string, err error) {
	const lookup = "SELECT private_key, public_key FROM web_push_keys WHERE id = 1"
	err = s.db.QueryRowContext(ctx, lookup).Scan(&private, &public)
	if !errors.Is(err, sql.ErrNoRows) {
		return
	}
	private, public, err = webpush.GenerateVAPIDKeys()
	if err != nil {
		return
	}
	if _, err = s.db.ExecContext(ctx, "INSERT OR IGNORE INTO web_push_keys VALUES (1,?,?)", private, public); err != nil {
		return
	}
	err = s.db.QueryRowContext(ctx, lookup).Scan(&private, &public)
	return
}

type PushDevice struct {
	SignIn                         SignIn
	Owner                          string
	Subscription                   webpush.Subscription
	Commands, Applications, Badges bool
}

func (s *Store) SetPushDevice(ctx context.Context, d PushDevice) error {
	// One active sign-in per browser subscription, even after signing back in.
	_, err := s.db.ExecContext(ctx, `INSERT OR REPLACE INTO web_push_devices
  (sign_in_id, owner_id, endpoint, p256dh, auth, commands, applications, badges) VALUES (?,?,?,?,?,?,?,?)`,
		d.SignIn.ID, d.Owner, d.Subscription.Endpoint, d.Subscription.Keys.P256dh, d.Subscription.Keys.Auth, d.Commands, d.Applications, d.Badges)
	return err
}

type PushPreferences struct {
	Commands     *bool `json:"commands"`
	Applications *bool `json:"applications"`
	Badges       *bool `json:"badges"`
}

func (s *Store) SetPushPreferences(ctx context.Context, id, owner string, prefs PushPreferences) error {
	_, err := s.db.ExecContext(ctx, `UPDATE web_push_devices SET
 commands = COALESCE(?, commands), applications = COALESCE(?, applications), badges = COALESCE(?, badges)
 WHERE sign_in_id = ? AND owner_id = ?`, prefs.Commands, prefs.Applications, prefs.Badges, id, owner)
	return err
}

func (s *Store) RemovePushDevice(ctx context.Context, id, endpoint string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM web_push_devices WHERE sign_in_id=? AND endpoint=?", id, endpoint)
	return err
}

// PushDevice loads only the subscription belonging to this signed-in browser.
// Test messages use the stored endpoint and keys, never client-supplied keys.
func (s *Store) PushDevice(ctx context.Context, id, owner, endpoint string) (PushDevice, bool, error) {
	var d PushDevice
	err := s.db.QueryRowContext(ctx, `SELECT endpoint,p256dh,auth,commands,applications,badges
FROM web_push_devices WHERE sign_in_id=? AND owner_id=? AND endpoint=?`, id, owner, endpoint).Scan(
		&d.Subscription.Endpoint, &d.Subscription.Keys.P256dh, &d.Subscription.Keys.Auth, &d.Commands, &d.Applications, &d.Badges)
	if errors.Is(err, sql.ErrNoRows) {
		return d, false, nil
	}
	d.SignIn.ID = id
	d.Owner = owner
	return d, err == nil, err
}

func (s *Store) ClaimPushTest(ctx context.Context, d PushDevice, now time.Time) (bool, error) {
	result, err := s.db.ExecContext(ctx, `UPDATE web_push_devices SET last_test=?
 WHERE sign_in_id=? AND owner_id=? AND endpoint=? AND last_test<=?`, now.Unix(), d.SignIn.ID, d.Owner, d.Subscription.Endpoint, now.Unix()-10)
	if err != nil {
		return false, err
	}
	n, err := result.RowsAffected()
	return n == 1, err
}

// PushDevices resolves the session owner on the host and never extends a sign-in.
func (s *Store) PushDevices(ctx context.Context, workspace string, command bool, now time.Time) ([]PushDevice, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT d.owner_id,d.endpoint,d.p256dh,d.auth,d.badges,a.id,a.account,a.credential_tag
FROM web_push_devices d JOIN workspaces w ON w.owner_id = d.owner_id
JOIN auth_sign_ins a ON a.id = d.sign_in_id
WHERE w.id = ? AND (CASE WHEN ? THEN d.commands ELSE d.applications END) AND a.revoked_at IS NULL
  AND a.expires_at > ? AND a.last_seen_at + a.idle_seconds > ?`, workspace, command, now.Unix(), now.Unix())
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var devices []PushDevice
	for rows.Next() {
		var d PushDevice
		if err := rows.Scan(&d.Owner, &d.Subscription.Endpoint, &d.Subscription.Keys.P256dh, &d.Subscription.Keys.Auth, &d.Badges, &d.SignIn.ID, &d.SignIn.Account, &d.SignIn.CredentialTag); err != nil {
			return nil, err
		}
		devices = append(devices, d)
	}
	return devices, rows.Err()
}
