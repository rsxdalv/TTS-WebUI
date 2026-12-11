package modelcatalog

import (
	"errors"
	"net/url"
	"strconv"
)

// parseQuery reads the filters, order and page of /models and /facets from a
// query string. The error is what the caller did wrong.
func parseQuery(v url.Values) (Query, error) {
	q := Query{
		Text: v.Get("q"), Task: v.Get("task"), Origin: v.Get("origin"), Family: v.Get("family"), Kind: v.Get("kind"),
		Language: v.Get("lang"), License: v.Get("license"), Precision: v.Get("precision"), Quality: v.Get("quality"),
		Streaming: v.Get("streaming"), Sort: v.Get("sort"),
	}
	for name, dst := range map[string]*float64{"max_mb": &q.MaxMB, "min_mb": &q.MinMB} {
		if x := v.Get(name); x != "" {
			f, err := strconv.ParseFloat(x, 64)
			if err != nil || f < 0 {
				return q, errors.New(name + " must be a number of megabytes")
			}
			*dst = f
		}
	}
	for name, dst := range map[string]*int{"limit": &q.Limit, "offset": &q.Offset} {
		if x := v.Get(name); x != "" {
			n, err := strconv.Atoi(x)
			if err != nil || n < 0 {
				return q, errors.New(name + " must be a non-negative integer")
			}
			*dst = n
		}
	}
	if x := v.Get("pinned"); x != "" {
		b, err := strconv.ParseBool(x)
		if err != nil {
			return q, errors.New("pinned must be true or false")
		}
		q.Pinned = &b
	}
	for name, dst := range map[string]*bool{"runnable": &q.Runnable, "stack": &q.Stack, "license_known": &q.LicenseKnown} {
		if x := v.Get(name); x != "" {
			b, err := strconv.ParseBool(x)
			if err != nil {
				return q, errors.New(name + " must be true or false")
			}
			*dst = b
		}
	}
	return q, nil
}
