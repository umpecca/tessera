package terminal

import "testing"

func TestPushAlertsWithoutAttachedBrowser(t *testing.T) {
	events := make(chan PushEvent, 1)
	s := ManagedSession{manager: &Manager{Push: events}, workspaceID: "w", paneID: "p"}
	s.publishAlertLocked(Alert{Kind: "bell"})
	s.focused = true
	s.publishAlertLocked(Alert{Kind: "notification"})
	if len(events) != 0 {
		t.Fatal("pushed a bell or a focused alert")
	}
	s.focused = false
	status := 1
	s.publishAlertLocked(Alert{Kind: "command", Title: "secret", Status: &status})
	s.publishAlertLocked(Alert{Kind: "notification", Body: "private"})
	select {
	case event := <-events:
		if event != (PushEvent{Workspace: "w", Pane: "p", Kind: "command", Failed: true}) {
			t.Fatal("wrong command alert")
		}
	default:
		t.Fatal("no command alert")
	}
	s.publishAlertLocked(Alert{Kind: "notification", Body: "private"})
	if len(events) != 1 || (<-events).Kind != "notification" {
		t.Fatal("no program notification")
	}
}
