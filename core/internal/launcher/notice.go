package launcher

import (
	"encoding/json"
	"net/http"
)

// migrationURL is the guide an install on the old env is pointed to.
const migrationURL = "https://github.com/rsxdalv/TTS-WebUI/blob/main/documentation/core-rewrite/MIGRATION.md"

// Notice is the answer of GET /api/app/notice.
type Notice struct {
	// Legacy: the install runs on the old env (the folder has the old installer's files or one
	// of its markers). Text and URL are set then.
	Legacy bool   `json:"legacy"`
	Text   string `json:"text,omitempty"`
	URL    string `json:"url,omitempty"`
	// Backup: legacy-backup/ holds the old env after "Migrate with backup", so the
	// page offers "Restore from backup". Text is set then too.
	Backup bool `json:"backup,omitempty"`
}

func backupNotice() Notice {
	return Notice{
		Backup: true,
		URL:    migrationURL,
		Text: "The old Python environment is saved in " + backupDirName + "/. " +
			"Restore it to go back to it; the new layout's own folders (.venvs, platforms, cache) stay where they are. " +
			"Delete " + backupDirName + "/ yourself when you no longer need it.",
	}
}

func legacyNotice() Notice {
	return Notice{
		Legacy: true,
		URL:    migrationURL,
		Text: "This install still has the old shared Python environment. The app no longer uses it: " +
			"the Gradio server is gone, and each engine runs in its own uv venv, installed from the Extensions page. " +
			"Moving over keeps your outputs, voices, models and settings; the guide says how (documentation/core-rewrite/MIGRATION.md).",
	}
}

func (l *Launcher) handleNotice() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var n Notice
		switch {
		case l.legacy():
			n = legacyNotice()
			n.Backup = l.hasBackup() // a backup beside a legacy folder: both buttons are offered
		case l.hasBackup():
			n = backupNotice()
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(n)
	})
}
