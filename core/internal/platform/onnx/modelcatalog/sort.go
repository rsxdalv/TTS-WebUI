package modelcatalog

import "sort"

// sortEntries orders hits in place by a sort key: name (also for an unknown
// key) and -name (Z first), size (smallest first) and -size, downloads (most
// first) and -downloads, updated (newest first) and -updated, likes.
func sortEntries(hit []Entry, key string) {
	// an unknown size sorts after every known one, both ways
	bySize := func(desc bool) func(a, b Entry) bool {
		return func(a, b Entry) bool {
			if a.Size == 0 || b.Size == 0 {
				return a.Size != 0 && b.Size == 0
			}
			if desc {
				return a.Size > b.Size
			}
			return a.Size < b.Size
		}
	}
	// by name is by what the page shows: the title where there is one, the file or repo name between equal titles
	byName := func(a, b Entry) bool {
		x, y := lower(a.Title), lower(b.Title)
		if x == "" {
			x = lower(a.Name)
		}
		if y == "" {
			y = lower(b.Name)
		}
		if x != y {
			return x < y
		}
		return a.Name < b.Name
	}
	// an unknown date sorts after every known one, both ways
	oldest := func(a, b Entry) bool {
		if a.Updated.IsZero() || b.Updated.IsZero() {
			return !a.Updated.IsZero() && b.Updated.IsZero()
		}
		return a.Updated.Before(b.Updated)
	}
	less := map[string]func(a, b Entry) bool{
		"name":       byName,
		"-name":      func(a, b Entry) bool { return byName(b, a) },
		"size":       bySize(false),
		"-size":      bySize(true),
		"downloads":  func(a, b Entry) bool { return a.Downloads > b.Downloads },
		"-downloads": func(a, b Entry) bool { return a.Downloads < b.Downloads },
		"likes":      func(a, b Entry) bool { return a.Likes > b.Likes },
		"updated":    func(a, b Entry) bool { return a.Updated.After(b.Updated) },
		"-updated":   oldest,
	}[key]
	if less == nil {
		less = byName
	}
	sort.SliceStable(hit, func(i, j int) bool { return less(hit[i], hit[j]) })
}
