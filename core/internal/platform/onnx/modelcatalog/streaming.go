package modelcatalog

// markStreaming sets Entry.Streaming: the model takes audio as it arrives. Stub.
func markStreaming(_ *Entry) {}

// matchStreaming is the streaming filter (streaming=): "streaming", "offline",
// or "" for both. Stub: matches all.
func matchStreaming(_ Entry, _ string) bool { return true }

// countStreaming counts the entries under "streaming" and "offline". Stub.
func countStreaming(_ []Entry) map[string]int { return map[string]int{} }
