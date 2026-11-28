from .base import GET, POST, STREAM, SubBridge


class ExtCatalogBridge(SubBridge):
    """Extension lists and installs: ``/api/extcatalog/*`` in
    core/internal/serverpy/extcatalog.

    What Go answers, per operation (``kind`` is "interface" or "decorator"):
    - resolve(kind, extension_class): {"extensions": [...], "disabled_names": [...]},
      what to load for that kind and class, in order. Each extension has
      package_name, name, requirements, proxy ("native" or ""), enabled,
      autostart (interface only), installed and version (the main env's
      distribution version, "" for a native or built-in extension); disabled
      ones stay in the list. For
      decorators, disabled_names is the whole disabled_decorators list: package
      names and decorator function names.
    - install(package_name), uninstall(package_name): generators that yield the
      console HTML (output lines joined with <br />) as the command runs
    - check_dependencies(package_name): the same stream for a pip dry run of the
      package's requirements (not for native extensions)
    - latest_version(package_name): the version a pip dry run would install, or
      "Already up to date (sometimes incorrect)"

    install covers both kinds of extension: Go reads proxy from the lists and
    runs pip in the main env or sets up .venvs/<package> with uv and the torch
    build for the GPU in installer_scripts/.gpu.
    """

    name = "extcatalog"
    ops = {
        "resolve": (GET, ("kind", "extension_class")),
        "install": (STREAM, ("package_name",)),
        "uninstall": (STREAM, ("package_name",)),
        "check_dependencies": (STREAM, ("package_name",)),
        "latest_version": (POST, ("package_name",)),
    }
