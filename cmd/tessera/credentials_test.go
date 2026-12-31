package main

import (
	"io"
	"os"
	"os/exec"
	"strings"
	"testing"

	"tessera/internal/auth"
	"tessera/internal/update"
)

func TestRuntimeCredentials(t *testing.T) {
	for _, test := range []struct {
		name, input, want string
		flags             credentialFlags
	}{
		{"argument", "", "secret", credentialFlags{username: "alice", password: "secret", usernameSet: true, passwordSet: true}},
		{"stdin", "stdin-secret\nignored\n", "stdin-secret", credentialFlags{username: "alice", fromStdin: true, usernameSet: true, stdinSet: true}},
		{"crlf", "secret\r\n", "secret", credentialFlags{username: "alice", fromStdin: true, usernameSet: true, stdinSet: true}},
		{"eof", "secret", "secret", credentialFlags{username: "alice", fromStdin: true, usernameSet: true, stdinSet: true}},
		{"spaces", " secret \n", " secret ", credentialFlags{username: "alice", fromStdin: true, usernameSet: true, stdinSet: true}},
	} {
		t.Run(test.name, func(t *testing.T) {
			account, err := test.flags.account("", nil, strings.NewReader(test.input))
			if err != nil || account == nil || account.Name != "alice" || !account.Admin {
				t.Fatalf("account = %v, %v", account != nil, err)
			}
			if ok, err := auth.VerifyPassword(account.Hash, []byte(test.want)); err != nil || !ok {
				t.Fatal("password not preserved")
			}
			if test.flags.password != "" {
				t.Fatal("retained plaintext flag value")
			}
		})
	}
}

func TestRuntimeCredentialsRejectIncompleteConflictingAndOversizedInput(t *testing.T) {
	for _, flags := range []credentialFlags{
		{username: "alice", usernameSet: true},
		{password: "secret", passwordSet: true},
		{fromStdin: true, stdinSet: true},
		{username: "", usernameSet: true, password: "secret", passwordSet: true},
		{username: "bad name", usernameSet: true, password: "secret", passwordSet: true},
		{username: "alice", usernameSet: true, passwordSet: true},
		{username: "alice", usernameSet: true, fromStdin: true, stdinSet: true},
		{username: "alice", usernameSet: true, fromStdin: true, password: "secret", passwordSet: true},
		{username: "alice", usernameSet: true, password: strings.Repeat("s", 1025), passwordSet: true},
		{stdinSet: true},
	} {
		if _, err := flags.account("", nil, strings.NewReader("")); err == nil {
			t.Fatal("accepted invalid flags")
		}
	}
	for _, mode := range []string{"off", "system", "invalid"} {
		flags := credentialFlags{username: "alice", usernameSet: true, password: "secret", passwordSet: true}
		if _, err := flags.account(mode, nil, nil); err == nil {
			t.Fatal("accepted conflicting mode")
		}
	}
	flags := credentialFlags{username: "alice", usernameSet: true, password: "secret", passwordSet: true}
	if _, err := flags.account("file", []string{"alice"}, nil); err == nil {
		t.Fatal("accepted roster")
	}
	flags = credentialFlags{username: "alice", usernameSet: true, fromStdin: true, stdinSet: true}
	if _, err := flags.account("", nil, io.LimitReader(strings.NewReader(strings.Repeat("s", 100000)), 100000)); err == nil {
		t.Fatal("accepted oversized stdin")
	}
	var unset credentialFlags
	if account, err := unset.account("system", nil, nil); err != nil || account != nil {
		t.Fatal("changed unflagged behavior")
	}
}

func TestStdinAccountAcrossUpdates(t *testing.T) {
	const stage = "TESSERA_TEST_UPDATE_STAGE"
	const password = "test-only-password"
	step := os.Getenv(stage)
	if step == "" {
		cmd := exec.Command(os.Args[0], "-test.run=^TestStdinAccountAcrossUpdates$")
		cmd.Env = append(os.Environ(), stage+"=initial")
		cmd.Stdin = strings.NewReader(password + "\n")
		if output, err := cmd.CombinedOutput(); err != nil || strings.Contains(string(output), password) || strings.Contains(string(output), "$argon2id$") {
			t.Fatalf("update subprocess failed or exposed credentials (exit error %v)", err)
		}
		return
	}
	// Each replacement must verify the same password before acknowledging
	// readiness. Propagate a nested failure back through the readiness markers.
	if step != "initial" {
		defer func() {
			if t.Failed() {
				_ = update.SignalReplacementFailure(io.ErrUnexpectedEOF)
			} else if err := update.SignalReplacementReady(); err != nil {
				t.Error(err)
			}
		}()
	}
	flags := credentialFlags{username: "alice", usernameSet: true, fromStdin: true, stdinSet: true}
	account, err := flags.account("", nil, os.Stdin)
	if err != nil || account.Name != "alice" || !account.Admin {
		t.Fatal("CLI account lost")
	}
	if ok, err := auth.VerifyPassword(account.Hash, []byte(password)); err != nil || !ok {
		t.Fatal("password changed")
	}
	for _, entry := range append(os.Environ(), os.Args...) {
		if strings.Contains(entry, password) || strings.Contains(entry, account.Hash) {
			t.Fatal("credentials in process metadata")
		}
	}
	switch step {
	case "initial":
		if rest, err := io.ReadAll(os.Stdin); err != nil || len(rest) != 0 {
			t.Fatal("original stdin not exhausted")
		}
		t.Setenv(stage, "first")
	case "first":
		t.Setenv(stage, "second")
	case "second":
		return
	default:
		t.Fatal("unexpected stage")
	}
	updater, err := update.New("test")
	if err != nil {
		t.Fatal(err)
	}
	if err := flags.spawnReplacement(updater, account); err != nil {
		t.Fatal(err)
	}
}

func TestInvalidUpdateCredentials(t *testing.T) {
	t.Setenv("TESSERA_UPDATE_READY_FILE", "test")
	t.Setenv("TESSERA_UPDATE_HASH_STDIN", "1")
	flags := credentialFlags{username: "alice", usernameSet: true, fromStdin: true, stdinSet: true}
	for _, data := range []string{"", "plaintext", strings.Repeat("x", update.MaxReplacementHashBytes+1)} {
		if account, err := flags.account("", nil, strings.NewReader(data)); err == nil || account != nil {
			t.Fatal("accepted malformed handoff")
		}
	}
	var unset credentialFlags
	if _, err := unset.account("", nil, nil); err == nil {
		t.Fatal("lost credentials without failing startup")
	}
}
