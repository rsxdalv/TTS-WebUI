package react_ui_backend

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestExtensionManageForwardsOnlyWhatItShould(t *testing.T) {
	f := newFakeCore(t)
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h := newExtensionManage(core)

	call := func(path, pkg, op, host, ct, body string) int {
		r := httptest.NewRequest("POST", "http://"+host+path, strings.NewReader(body))
		if pkg != "" {
			r.SetPathValue("pkg", pkg)
		}
		if op != "" {
			r.SetPathValue("op", op)
		}
		if ct != "" {
			r.Header.Set("Content-Type", ct)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	const js, k = "application/json", "tts_webui_extension.kokoro"
	for name, c := range map[string]struct {
		path, pkg, op, host, ct, body string
		want                          int
	}{
		"stop":              {"/api/go-data/engines/" + k + "/stop", k, "", "127.0.0.1:3000", js, `{}`, 200},
		"stop bad name":     {"/api/go-data/engines/x/stop", "../x", "", "127.0.0.1:3000", js, `{}`, 400},
		"stop form":         {"/api/go-data/engines/" + k + "/stop", k, "", "127.0.0.1:3000", "text/plain", `{}`, 415},
		"stop shim":         {"/api/go-data/engines/" + k + "/stop?variant=shim", k, "", "127.0.0.1:3000", js, `{}`, 200},
		"stop bad variant":  {"/api/go-data/engines/" + k + "/stop?variant=x%26y", k, "", "127.0.0.1:3000", js, `{}`, 400},
		"enable":            {"/api/go-data/extension-config/enable", "", "enable", "127.0.0.1:3000", js, `{"package_name":"` + k + `"}`, 200},
		"disable":           {"/api/go-data/extension-config/disable", "", "disable", "localhost:3000", js, `{"package_name":"` + k + `"}`, 200},
		"autostart on":      {"/api/go-data/extension-config/autostart", "", "autostart", "127.0.0.1:3000", js, `{"package_name":"` + k + `","enabled":true}`, 200},
		"autostart missing": {"/api/go-data/extension-config/autostart", "", "autostart", "127.0.0.1:3000", js, `{"package_name":"` + k + `"}`, 400},
		"enable with flag":  {"/api/go-data/extension-config/enable", "", "enable", "127.0.0.1:3000", js, `{"package_name":"` + k + `","enabled":false}`, 400},
		"ui-stage":          {"/api/go-data/extension-config/ui-stage", "", "ui-stage", "127.0.0.1:3000", js, `{"package_name":"` + k + `","ui_stage":"bundled"}`, 200},
		"ui-stage clear":    {"/api/go-data/extension-config/ui-stage", "", "ui-stage", "127.0.0.1:3000", js, `{"package_name":"` + k + `","ui_stage":""}`, 200},
		"ui-stage missing":  {"/api/go-data/extension-config/ui-stage", "", "ui-stage", "127.0.0.1:3000", js, `{"package_name":"` + k + `"}`, 400},
		"ui-stage + flag":   {"/api/go-data/extension-config/ui-stage", "", "ui-stage", "127.0.0.1:3000", js, `{"package_name":"` + k + `","ui_stage":"lite","enabled":true}`, 400},
		"stage on enable":   {"/api/go-data/extension-config/enable", "", "enable", "127.0.0.1:3000", js, `{"package_name":"` + k + `","ui_stage":"lite"}`, 400},
		"other op":          {"/api/go-data/extension-config/set-value", "", "set-value", "127.0.0.1:3000", js, `{"package_name":"x"}`, 404},
		"extra field":       {"/api/go-data/extension-config/enable", "", "enable", "127.0.0.1:3000", js, `{"package_name":"` + k + `","namespace":"x"}`, 400},
	} {
		if got := call(c.path, c.pkg, c.op, c.host, c.ct, c.body); got != c.want {
			t.Errorf("%s: %d, want %d", name, got, c.want)
		}
	}
	got := strings.Join(f.requests(), "\n")
	for _, want := range []string{
		"POST /api/extensions/" + k + "/stop {}",
		"POST /api/extensions/" + k + "/stop?variant=shim {}",
		`POST /api/config/extension-enable {"package_name":"` + k + `"}`,
		`POST /api/config/extension-disable {"package_name":"` + k + `"}`,
		`POST /api/config/extension-autostart {"enabled":true,"package_name":"` + k + `"}`,
		`POST /api/config/extension-ui-stage {"package_name":"` + k + `","ui_stage":"bundled"}`,
		`POST /api/config/extension-ui-stage {"package_name":"` + k + `","ui_stage":""}`,
	} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %q in:\n%s", want, got)
		}
	}
	if n := len(f.requests()); n != 7 {
		t.Errorf("%d requests reached the control API, want 7:\n%s", n, got)
	}
}
