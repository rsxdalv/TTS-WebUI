#!/usr/bin/env python3
"""Reads the CUDA architectures of PyTorch wheels, to check or refresh the table in
core/internal/torchrows/cudabuilds.go.

    python3 core/scripts/torch-arch-list.py cu126=2.11.0 cu130=2.13.0 ...

For each tag=version it takes the cp310 Linux x86_64 wheel (old ones are named linux_x86_64) from
https://download.pytorch.org/whl/<tag>/torch/, reads only torch/lib/libtorch_python.so
out of it with HTTP range requests (about 30 MB, not the whole 500 MB wheel), and prints the
architecture list compiled into it: what torch.cuda.get_arch_list() returns. sm_86 is 8.6.

Nothing is installed or written. It needs only the standard library and network access to
download.pytorch.org.
"""
import io
import re
import sys
import urllib.request
import zipfile


class HttpFile(io.RawIOBase):
    """A read-only seekable file over HTTP range requests."""

    def __init__(self, url):
        self.url, self.pos = url, 0
        head = urllib.request.Request(url, method="HEAD")
        self.size = int(urllib.request.urlopen(head, timeout=60).headers["Content-Length"])

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, offset, whence=0):
        self.pos = (offset, self.pos + offset, self.size + offset)[whence]
        return self.pos

    def readinto(self, buf):
        end = min(self.pos + len(buf), self.size) - 1
        if end < self.pos:
            return 0
        req = urllib.request.Request(self.url, headers={"Range": f"bytes={self.pos}-{end}"})
        data = urllib.request.urlopen(req, timeout=300).read()
        buf[: len(data)] = data
        self.pos += len(data)
        return len(data)


def wheel_url(tag, version):
    page = urllib.request.urlopen(f"https://download.pytorch.org/whl/{tag}/torch/", timeout=60).read().decode()
    pattern = r'href="([^"]*torch-' + re.escape(version) + r"(?:%2B|\+)" + re.escape(tag) + r'-cp310-cp310-(?:many)?linux[^"#]*x86_64[^"#]*)'
    found = re.findall(pattern, page)
    return found[0] if found else None


def arch_list(url):
    archive = zipfile.ZipFile(HttpFile(url))
    name = next(n for n in archive.namelist() if n.endswith("torch/lib/libtorch_python.so"))
    runs = re.findall(rb"(?:sm_\d+[a-z]? ?)+", archive.read(name))
    return max(runs, key=len).decode().split()


if __name__ == "__main__":
    if len(sys.argv) < 2 or any("=" not in a for a in sys.argv[1:]):
        sys.exit(__doc__)
    for arg in sys.argv[1:]:
        tag, version = arg.split("=", 1)
        url = wheel_url(tag, version)
        print(f"{tag} torch {version}: " + (" ".join(arch_list(url)) if url else "no cp310 Linux x86_64 wheel"))
