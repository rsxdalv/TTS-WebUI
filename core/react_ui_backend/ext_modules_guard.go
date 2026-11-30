package react_ui_backend

import "net/http"

// notOnControl answers a Claim.NormalOnly route on the control port while the
// setting that blocks add-on modules there is on (proxy.block_add_ons_on_control,
// on by default). Add-on modules are trusted code that runs with the page's
// privileges; on the control origin that would include the installer's API, so
// their scripts are served on the normal port only (SECURITY-NOTES.md). 403, not
// 404, and the same shape as a blocked privileged route, so the page can say why.
func notOnControl(controlPort int) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeJSONStatus(w, http.StatusForbidden, map[string]any{
			"error": "add-on modules are not loaded on the control port: their code would run next to the installer. " +
				"Open the app on its normal port to use them (Settings > Server settings: \"The control port does not load add-ons\" turns this block off)",
			"blocked":      true,
			"control_port": controlPort,
		})
	})
}
