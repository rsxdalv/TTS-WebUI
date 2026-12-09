package mcp

import "context"

// Clips is where the audio of a speech-to-text run comes from. A tool argument never carries a
// path or an address: it names a clip the host already holds, and the host opens it.
type Clips interface {
	// Recent are the names of the newest clips, the newest first.
	Recent(ctx context.Context) []string
	// Open is the WAV of one clip. A name the host does not know is an error.
	Open(ctx context.Context, name string) ([]byte, error)
}

// maxClipsShown is how many names describe_capability lists.
const maxClipsShown = 12

// maxTranscriptChars bounds the transcript a run hands the model.
const maxTranscriptChars = 20000
