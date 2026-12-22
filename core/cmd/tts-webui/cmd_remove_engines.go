package main

import (
	"bufio"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"strconv"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/bundle"
	"github.com/rsxdalv/TTS-WebUI/core/internal/launcher"
	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/uninstall"
)

const removeTitle = "TTS WebUI"

// runRemoveEngines is `tts-webui remove-engines`: it deletes the engines and
// models of an install after asking. dialog reports that --dialog was given, so
// the caller does not wait for a key press in a console nobody is looking at.
func runRemoveEngines(args []string, in io.Reader, out io.Writer) (dialog bool, err error) {
	fs := flag.NewFlagSet("tts-webui remove-engines", flag.ContinueOnError)
	rootDir := fs.String("root", "", "install root directory (default: the same as for launch)")
	yes := fs.Bool("yes", false, "delete without asking")
	useDialog := fs.Bool("dialog", false, "ask in a window instead of the terminal (Windows; the uninstaller uses it)")
	if err := fs.Parse(args); err != nil {
		return false, err
	}
	dialog = *useDialog

	var root paths.Root
	if *rootDir != "" {
		root, err = paths.New(*rootDir)
	} else {
		root, _, err = paths.Default(bundle.Payload() != nil)
	}
	if err != nil {
		return dialog, err
	}

	items, err := uninstall.Plan(root)
	// An uninstall of a program that was never started has nothing to ask about.
	if dialog && errors.Is(err, uninstall.ErrNoInstall) {
		return dialog, nil
	}
	if err != nil {
		return dialog, err
	}
	if len(items) == 0 {
		fmt.Fprintf(out, "There are no engines or models to delete in %s\n", root.Dir())
		return dialog, nil
	}

	port := launcher.ControlPort(root.Dir())
	if listening(port) {
		msg := fmt.Sprintf("TTS WebUI seems to be running (port %d is in use). Close it, then run this again. Nothing was deleted.", port)
		if dialog {
			showMessage(removeTitle, msg+"\n\nThe files are in "+root.Dir())
		}
		return dialog, errors.New(msg)
	}

	question := removeQuestion(root.Dir(), items)
	switch {
	case dialog:
		if !askYesNo(removeTitle, question) {
			return dialog, nil
		}
	case !*yes:
		fmt.Fprintf(out, "%s [y/N] ", question)
		line, _ := bufio.NewReader(in).ReadString('\n')
		if a := strings.ToLower(strings.TrimSpace(line)); a != "y" && a != "yes" {
			fmt.Fprintln(out, "Nothing was deleted.")
			return dialog, nil
		}
	}

	if err := uninstall.Remove(items); err != nil {
		if dialog {
			showMessage(removeTitle, "Some files could not be deleted. What is left is in "+root.Dir())
		}
		return dialog, fmt.Errorf("some files could not be deleted: %w", err)
	}
	fmt.Fprintln(out, "Engines and models deleted.")
	return dialog, nil
}

func removeQuestion(dir string, items []uninstall.Item) string {
	var b strings.Builder
	var total int64
	fmt.Fprintf(&b, "Delete the downloaded engines and models in %s?\n\n", dir)
	for _, it := range items {
		total += it.Bytes
		fmt.Fprintf(&b, "  %s: %s\n", it.What, sizeText(it.Bytes))
	}
	fmt.Fprintf(&b, "\nThis frees %s. Your outputs, voices, settings and API keys are kept, and so are "+
		"the models in data/models and any model cache outside this folder.\n\n", sizeText(total))
	b.WriteString("Delete them?")
	return b.String()
}

func sizeText(n int64) string {
	switch {
	case n >= 1<<30:
		return strconv.FormatFloat(float64(n)/(1<<30), 'f', 1, 64) + " GB"
	case n >= 1<<20:
		return strconv.FormatInt(n>>20, 10) + " MB"
	default:
		return "under 1 MB"
	}
}

// listening reports whether something accepts connections on the local port.
func listening(port int) bool {
	c, err := net.DialTimeout("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)), 500*time.Millisecond)
	if err != nil {
		return false
	}
	_ = c.Close()
	return true
}
