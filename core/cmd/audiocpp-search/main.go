// Command audiocpp-search is a standalone mini server that lists and searches every
// model audio.cpp knows: all 152 families of its model_specs, every task, every
// package (formats, sizes, several GGUF files, community repos), each with tags
// ("test-model", "broken", "third-party", "gated", ...) to filter on.
// It is not part of tts-webui; the app's "audio.cpp searcher" page reads it directly.
//
//	go run ./cmd/audiocpp-search -addr 127.0.0.1:8098
//	curl "http://127.0.0.1:8098/models?q=piper&task=tts&no_tag=broken,third-party&max_mb=500"
//
// The list is catalog.json, written by core/cmd/audiocpp-models -all (see its doc) and
// embedded here; -data reads another file instead. Nothing here downloads a model.
package main

import (
	_ "embed"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
)

//go:embed catalog.json
var embedded []byte

func main() {
	addr := flag.String("addr", "127.0.0.1:8098", "listen address (loopback by default)")
	data := flag.String("data", "", "a catalog.json written by audiocpp-models -all, instead of the embedded one")
	flag.Parse()
	raw := embedded
	if *data != "" {
		b, err := os.ReadFile(*data)
		if err != nil {
			log.Fatal(err)
		}
		raw = b
	}
	c, err := load(raw)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("audiocpp-search: %d families, %d packages (audio.cpp %s) on http://%s/\n", len(c.Families), c.packages(), c.Tag, *addr)
	log.Fatal(http.ListenAndServe(*addr, c.handler()))
}
