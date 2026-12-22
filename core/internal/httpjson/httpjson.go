// Package httpjson writes the JSON answers of the control API and of the OpenAI API.
// The React UI's own routes answer with react_ui_backend/apijson, whose headers differ.
package httpjson

import (
	"encoding/json"
	"net/http"
)

// Write answers code with v as one line of JSON.
func Write(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

// Error answers code with {"error": msg}.
func Error(w http.ResponseWriter, code int, msg string) {
	Write(w, code, map[string]string{"error": msg})
}

// WriteNoStore is Write for an answer that must not be cached.
func WriteNoStore(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Cache-Control", "no-store")
	Write(w, code, v)
}

// ErrorNoStore is Error for an answer that must not be cached.
func ErrorNoStore(w http.ResponseWriter, code int, msg string) {
	WriteNoStore(w, code, map[string]string{"error": msg})
}
