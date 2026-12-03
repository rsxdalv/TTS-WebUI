// Command historyd serves only the history API, without the whole launcher:
//
//	historyd -root <project root> -addr 127.0.0.1:18081 -token dev
//
// See history.Store.Handler for the API and who it answers.
package main

import (
	"flag"
	"log"
	"net/http"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/history"
)

func main() {
	root := flag.String("root", ".", "project root (holds outputs/, favorites/, collections/)")
	addr := flag.String("addr", "127.0.0.1:18081", "listen address (loopback only)")
	token := flag.String("token", "dev", "shared secret for X-TTS-Core-Token")
	flag.Parse()

	mux := http.NewServeMux()
	mux.Handle(history.Prefix, history.New(history.Options{Root: *root, Token: *token, Logf: log.Printf}).Handler())
	srv := &http.Server{Addr: *addr, Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	log.Printf("historyd: %s on %s", *root, *addr)
	log.Fatal(srv.ListenAndServe())
}
