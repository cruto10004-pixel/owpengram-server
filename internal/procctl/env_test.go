package procctl

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// findRepoRoot walks up from the test's working directory looking for
// .env.example -- the same file server-panel.py parses -- so this test
// exercises the real file, not a synthetic fixture that could drift from it.
func findRepoRoot(t *testing.T) string {
	t.Helper()
	dir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, ".env.example")); err == nil {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			t.Fatal(".env.example not found above test directory")
		}
		dir = parent
	}
}

func TestReadEnvGroupsParsesRealTemplate(t *testing.T) {
	root := findRepoRoot(t)
	m := NewManager(root)
	groups, err := m.ReadEnvGroups()
	if err != nil {
		t.Fatal(err)
	}
	if len(groups) == 0 {
		t.Fatal("expected at least one group from .env.example")
	}
	found := map[string]bool{}
	for _, g := range groups {
		if g.Title == "" {
			t.Errorf("group with empty title, description=%q", g.Description)
		}
		if len(g.Fields) == 0 {
			t.Errorf("group %q has no fields", g.Title)
		}
		for _, f := range g.Fields {
			if !strings.HasPrefix(f.Key, "TELESRV_") {
				t.Errorf("field key %q missing TELESRV_ prefix", f.Key)
			}
			found[f.Key] = true
		}
	}
	// A couple of fields we know exist in the real file (checked above) --
	// pins the parser to the actual format, not just "produces something".
	for _, key := range []string{"TELESRV_LISTEN", "TELESRV_ADVERTISE_IP", "TELESRV_DC"} {
		if !found[key] {
			t.Errorf("expected field %s in parsed groups", key)
		}
	}
	// The advanced/internal-tuning section (after the "# ===..." banner) is
	// deliberately excluded -- mirrors server-panel.py's parse_env_template.
	if found["TELESRV_MTPROTO_RPC_MAX_INFLIGHT"] {
		t.Error("advanced/internal field leaked into panel-visible groups")
	}
}

func TestWriteEnvValuesRoundTrip(t *testing.T) {
	root := findRepoRoot(t)
	tmpl, err := os.ReadFile(filepath.Join(root, ".env.example"))
	if err != nil {
		t.Fatal(err)
	}

	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, ".env.example"), tmpl, 0o644); err != nil {
		t.Fatal(err)
	}

func TestReadEnvGroupsNeverParsesPlaceholders(t *testing.T) {
	m := NewManager(writeRepo(t))
	groups, err := m.ReadEnvGroups()
	if err != nil {
		t.Fatal(err)
	}
	if len(groups) != 2 {
		t.Fatalf("groups = %d, want 2", len(groups))
	}
	server := groups[0]
	if server.Title != "Server" || server.Description != "Telegram-compatible MTProto server settings" {
		t.Fatalf("server group = %+v", server)
	}
	if len(server.Fields) != 3 {
		t.Fatalf("server fields = %d, want 3", len(server.Fields))
	}
	if f := server.Fields[0]; f.Key != "TELESRV_PRODUCT_NAME" || f.Value != "telesrv" || !f.EnabledByDefault || f.Sensitive {
		t.Fatalf("product field = %+v", f)
	}
	if f := server.Fields[1]; f.Key != "TELESRV_ADMIN_UI_PASSWORD" || f.Value != "" || !f.Sensitive || f.DefaultValue != "changeme" {
		t.Fatalf("password field = %+v", f)
	}
	if f := server.Fields[2]; f.Key != "TELESRV_SECRET_CHAT_DELETE_FILE_AFTER_DOWNLOAD" || f.Sensitive {
		t.Fatalf("secret-chat field must not be sensitive: %+v", f)
	}
	opt := groups[1]
	if len(opt.Fields) != 2 {
		t.Fatalf("optional fields = %d, want 2", len(opt.Fields))
	}
	if f := opt.Fields[0]; f.Key != "TELESRV_API_TOKEN" || f.EnabledByDefault || !f.Sensitive || f.Value != "" {
		t.Fatalf("api token field = %+v", f)
	}
	if f := opt.Fields[1]; f.Key != "TELESRV_DEBUG_LOGS" || f.EnabledByDefault || f.Value != "" {
		t.Fatalf("debug logs field = %+v", f)
	}
}

func TestReadEnvGroupsFillsValuesFromEnv(t *testing.T) {
	dir := writeRepo(t)
	if err := os.WriteFile(filepath.Join(dir, ".env"), []byte("TELESRV_PRODUCT_NAME=my-server\nTELESRV_ADMIN_UI_PASSWORD=secretpw\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	m := NewManager(dir)
	groups, err := m.ReadEnvGroups()
	if err != nil {
		t.Fatal(err)
	}
	if v := groups[0].Fields[0].Value; v != "my-server" {
		t.Fatalf(".env value not picked up: %q", v)
	}
	if v := groups[0].Fields[1].Value; v != "" {
		t.Fatalf("sensitive password value leaked: %q", v)
	}

	// Optional secret field enabled in .env is also redacted.
	if err := os.WriteFile(filepath.Join(dir, ".env"), []byte("TELESRV_API_TOKEN=abc123\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	groups2, err := m.ReadEnvGroups()
	if err != nil {
		t.Fatal(err)
	}
	if v := groups[1].Fields[0].Value; v != "" {
		t.Fatalf("sensitive API token leaked: %q", v)
	}
}

func TestWriteEnvValuesRewritesInPlacePreservingLayout(t *testing.T) {
	dir := writeRepo(t)
	if err := os.WriteFile(filepath.Join(dir, ".env"), []byte("TELESRV_ADMIN_UI_PASSWORD=existingpw\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	m := NewManager(dir)
	if err := m.WriteEnvValues(map[string]string{"TELESRV_PRODUCT_NAME": "renamed"}); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(dir, ".env"))
	if err != nil {
		t.Fatal(err)
	}
	got := string(data)
	// Header/comment layout preserved verbatim.
	if !strings.Contains(got, "## Server -- Telegram-compatible MTProto server settings") ||
		!strings.Contains(got, "# Product name shown to the clients") {
		t.Fatalf("layout not preserved:\n%s", got)
	}
	// Only the touched key rewrote; the untouched password kept its .env value.
	if !strings.Contains(got, "TELESRV_PRODUCT_NAME=renamed") {
		t.Fatalf("touched key not updated:\n%s", got)
	}
	if !strings.Contains(got, "TELESRV_ADMIN_UI_PASSWORD=existingpw") {
		t.Fatalf("untouched existing value was not preserved:\n%s", got)
	}
}

func TestWriteEnvValuesUncommentsOptionalField(t *testing.T) {
	dir := writeRepo(t)
	if err := os.WriteFile(filepath.Join(dir, ".env"), []byte("TELESRV_ADMIN_UI_PASSWORD=existingpw\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	m := NewManager(dir)
	if err := m.WriteEnvValues(map[string]string{"TELESRV_API_TOKEN": "tok-123", "TELESRV_DEBUG_LOGS": ""}); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(dir, ".env"))
	if err != nil {
		t.Fatal(err)
	}
	got := string(data)
	if !strings.Contains(got, "TELESRV_API_TOKEN=tok-123") {
		t.Fatalf("optional field not uncommented+set:\n%s", got)
	}
	// Empty value keeps the commented-out template line.
	if !strings.Contains(got, "# TELESRV_DEBUG_LOGS=false") {
		t.Fatalf("empty optional field should stay commented:\n%s", got)
	}
}

func TestWriteEnvValuesClearsOptionalFieldBackToCommented(t *testing.T) {
	dir := writeRepo(t)
	if err := os.WriteFile(filepath.Join(dir, ".env"), []byte("TELESRV_API_TOKEN=tok-123\nTELESRV_ADMIN_UI_PASSWORD=existingpw\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	m := NewManager(dir)
	if err := m.WriteEnvValues(map[string]string{"TELESRV_API_TOKEN": ""}); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(dir, ".env"))
	if err != nil {
		t.Fatal(err)
	}
	got := string(data)
	// Clearing an active optional field falls back to the template's commented line.
	if strings.Contains(got, "TELESRV_API_TOKEN=tok-123") || !strings.Contains(got, "# TELESRV_API_TOKEN=") {
		t.Fatalf("cleared optional field should revert to commented template line:\n%s", got)
	}
}

func TestReadEnvGroupsMissingTemplateReturnsEmpty(t *testing.T) {
	m := NewManager(t.TempDir())
	groups, err := m.ReadEnvGroups()
	if err != nil || len(groups) != 0 {
		t.Fatalf("groups=%d err=%v", len(groups), err)
	}
}

// TestRepoEnvExampleGroups ensure the shipped .env.example keeps staying a
// valid template the panel can actually edit: every key must end up inside a
// `##` group (fields that fall between a section break and the next header —
// or before the first header — are orphaned and silently dropped from the
// panel), and no header may be a lone `## line` the regex refuses.
func TestRepoEnvExampleGroups(t *testing.T) {
	repoRoot, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(repoRoot, ".env.example"))
	if err != nil {
		t.Fatal(err)
	}
	var templateKeys []string
	for _, raw := range strings.Split(string(data), "\n") {
		line := strings.TrimSpace(raw)
		if a := activeFieldRe.FindStringSubmatch(line); a != nil {
			templateKeys = append(templateKeys, a[1])
			continue
		}
		if c := commentedFieldRe.FindStringSubmatch(line); c != nil {
			templateKeys = append(templateKeys, c[1])
			continue
		}
	}
	if values["TELESRV_ADVERTISE_IP"] != "203.0.113.5" {
		t.Errorf("TELESRV_ADVERTISE_IP = %q, want 203.0.113.5", values["TELESRV_ADVERTISE_IP"])
	}
	if values["TELESRV_DC"] != "3" {
		t.Errorf("TELESRV_DC = %q, want 3", values["TELESRV_DC"])
	}
	// A field never touched by WriteEnvValues should still read back its
	// template default -- confirms the file's other lines/comments/layout
	// survived the rewrite untouched.
	if values["TELESRV_LISTEN"] == "" {
		t.Error("TELESRV_LISTEN lost its default after an unrelated field was written")
	}

	envPath := filepath.Join(dir, ".env")
	envData, err := os.ReadFile(envPath)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(envData), "TELESRV_ADVERTISE_IP=203.0.113.5") {
		t.Error(".env does not contain the written value verbatim")
	}
	// The file's descriptive comments (the reason server-panel.py rewrites
	// from the template instead of dumping bare key=value pairs) must
	// survive too.
	if !strings.Contains(string(envData), "Your server's public IP address.") {
		t.Error(".env lost .env.example's comment lines on write")
	}
}

// TestWriteEnvValuesPreservesUnrelatedCustomValues guards against a real
// regression: a save that only touches one section's keys used to reset
// every OTHER already-customized key (e.g. TELESRV_ADMIN_UI_PASSWORD) back
// to .env.example's bare template default, because the old implementation
// fell back to the template line instead of the current .env value for any
// key missing from that save's payload.
func TestWriteEnvValuesPreservesUnrelatedCustomValues(t *testing.T) {
	root := findRepoRoot(t)
	tmpl, err := os.ReadFile(filepath.Join(root, ".env.example"))
	if err != nil {
		t.Fatal(err)
	}

	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, ".env.example"), tmpl, 0o644); err != nil {
		t.Fatal(err)
	}

	m := NewManager(dir)

	// First save sets the admin password, as a one-time setup step would.
	if err := m.WriteEnvValues(map[string]string{
		"TELESRV_ADMIN_UI_PASSWORD": "s3cret",
	}); err != nil {
		t.Fatal(err)
	}

	// A later, unrelated save (e.g. the Storage page) that never mentions
	// the password must not disturb it.
	if err := m.WriteEnvValues(map[string]string{
		"TELESRV_STORAGE_MAX_TOTAL_BYTES": "209715200",
	}); err != nil {
		t.Fatal(err)
	}

	groups, err := m.ReadEnvGroups()
	if err != nil {
		t.Fatal(err)
	}
	values := map[string]string{}
	for _, g := range groups {
		for _, f := range g.Fields {
			values[f.Key] = f.Value
		}
	}
	if values["TELESRV_ADMIN_UI_PASSWORD"] != "s3cret" {
		t.Errorf("TELESRV_ADMIN_UI_PASSWORD = %q, want it preserved as \"s3cret\" after an unrelated save", values["TELESRV_ADMIN_UI_PASSWORD"])
	}
	if values["TELESRV_STORAGE_MAX_TOTAL_BYTES"] != "209715200" {
		t.Errorf("TELESRV_STORAGE_MAX_TOTAL_BYTES = %q, want 209715200", values["TELESRV_STORAGE_MAX_TOTAL_BYTES"])
	}
}
