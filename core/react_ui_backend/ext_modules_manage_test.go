package react_ui_backend

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func addOnsHandler(t *testing.T, root string, mode PrivilegedMode) http.Handler {
	t.Helper()
	h, err := NewHandler(Config{Root: root, Port: testPort, Routes: routes(t, "ext-ui-manage"), Privileged: mode, ControlPort: 7999})
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func addOnsCall(h http.Handler, method, path, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Host = "127.0.0.1:" + strconv.Itoa(testPort)
	req.RemoteAddr = "127.0.0.1:50000"
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestAddOnsManageRoutes(t *testing.T) {
	root := exportFixture(t)
	h := addOnsHandler(t, root, PrivilegedOpen) // the control port
	src := builtAddOn(t, "hello", nil)
	body, _ := json.Marshal(map[string]string{"dir": src})

	if rec := addOnsCall(h, http.MethodPost, "/api/go-data/add-ons/install", string(body)); rec.Code != 200 {
		t.Fatalf("install: %d %s", rec.Code, rec.Body)
	}
	rec := addOnsCall(h, http.MethodGet, "/api/go-data/add-ons", "")
	var list struct {
		AddOns []AddOnInfo `json:"add_ons"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &list)
	if rec.Code != 200 || len(list.AddOns) != 1 || list.AddOns[0].ID != "hello" || list.AddOns[0].Problem != "" {
		t.Fatalf("list: %d %s", rec.Code, rec.Body)
	}
	if rec := addOnsCall(h, http.MethodPost, "/api/go-data/add-ons/install", `{"dir":"relative/path"}`); rec.Code != 400 {
		t.Errorf("a relative dir: %d", rec.Code)
	}
	if rec := addOnsCall(h, http.MethodPost, "/api/go-data/add-ons/install", `{"dir":"`+strings.ReplaceAll(filepath.Join(root, "nope"), `\`, `\\`)+`"}`); rec.Code != 400 {
		t.Errorf("a missing dir: %d", rec.Code)
	}
	if rec := addOnsCall(h, http.MethodPost, "/api/go-data/add-ons/remove", `{"id":"../hello"}`); rec.Code != 400 {
		t.Errorf("a bad id: %d", rec.Code)
	}
	if rec := addOnsCall(h, http.MethodPost, "/api/go-data/add-ons/remove", `{"id":"hello"}`); rec.Code != 200 {
		t.Fatalf("remove: %d %s", rec.Code, rec.Body)
	}
	if rec := addOnsCall(h, http.MethodPost, "/api/go-data/add-ons/remove", `{"id":"hello"}`); rec.Code != 404 {
		t.Errorf("removing twice: %d", rec.Code)
	}
	if _, err := os.Stat(filepath.Join(root, AddOnsDir, "hello")); err == nil {
		t.Error("the folder is still there")
	}
}

// Installing runs someone's code in the page: the normal port refuses it, like the extension installer.
func TestAddOnsInstallIsPrivileged(t *testing.T) {
	h := addOnsHandler(t, exportFixture(t), PrivilegedBlocked) // the normal port
	body, _ := json.Marshal(map[string]string{"dir": builtAddOn(t, "hello", nil)})
	if rec := addOnsCall(h, http.MethodPost, "/api/go-data/add-ons/install", string(body)); rec.Code != http.StatusForbidden {
		t.Errorf("install on the normal port: %d, want 403", rec.Code)
	}
	if rec := addOnsCall(h, http.MethodPost, "/api/go-data/add-ons/remove", `{"id":"hello"}`); rec.Code != http.StatusForbidden {
		t.Errorf("remove on the normal port: %d, want 403", rec.Code)
	}
	if rec := addOnsCall(h, http.MethodGet, "/api/go-data/add-ons", ""); rec.Code != 200 {
		t.Errorf("the list is open: %d", rec.Code)
	}
}
