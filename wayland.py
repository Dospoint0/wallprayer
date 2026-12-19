"""Run the extracted prayer wallpaper on a Wayland layer-shell desktop.

Usage: python3 wayland.py [query]   e.g. python3 wayland.py "aesthetic=celestial"
The optional query string is passed to the wallpaper page (see the preview parameters in index.html).
"""
import signal
import sys
from pathlib import Path

try:
    import cairo
    import gi

    gi.require_version("Gdk", "3.0")
    gi.require_version("Gtk", "3.0")
    gi.require_version("GtkLayerShell", "0.1")
    gi.require_version("WebKit2", "4.1")
    from gi.repository import Gdk, GLib, Gtk, GtkLayerShell, WebKit2
except (ImportError, ValueError) as error:
    sys.exit(f"The wallpaper needs PyGObject, Pycairo, GTK 3, gtk-layer-shell and WebKit2GTK 4.1.\n{error}")


def launch():
    ready, _ = Gtk.init_check(None)
    if not ready or not GtkLayerShell.is_supported():
        sys.exit("Start the wallpaper inside a Wayland session with layer-shell support, such as Hyprland or Sway.")

    root = Path(__file__).resolve().parent
    # Source tree and exported package have different HTML entry-point names.
    entry = root / "wallpaper.html" if (root / "wallpaper.html").exists() else root / "index.html"
    query = sys.argv[1].lstrip("?") if len(sys.argv) > 1 else ""
    uri = entry.as_uri() + ("?" + query if query else "")
    display = Gdk.Display.get_default()
    windows = {}

    def add_monitor(_, monitor):
        window = Gtk.Window()
        GtkLayerShell.init_for_window(window)
        GtkLayerShell.set_namespace(window, "miqat-wallpaper")
        GtkLayerShell.set_monitor(window, monitor)
        GtkLayerShell.set_layer(window, GtkLayerShell.Layer.BACKGROUND)
        GtkLayerShell.set_keyboard_mode(window, GtkLayerShell.KeyboardMode.NONE)
        GtkLayerShell.set_exclusive_zone(window, -1)
        for edge in (GtkLayerShell.Edge.TOP, GtkLayerShell.Edge.BOTTOM,
                     GtkLayerShell.Edge.LEFT, GtkLayerShell.Edge.RIGHT):
            GtkLayerShell.set_anchor(window, edge, True)
        window.connect("realize", lambda surface: surface.input_shape_combine_region(cairo.Region()))
        browser = WebKit2.WebView()
        # Paint black before the page loads instead of flashing white.
        browser.set_background_color(Gdk.RGBA(0, 0, 0, 1))
        settings = browser.get_settings()
        settings.set_enable_developer_extras(False)
        settings.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.ON_DEMAND)
        window.add(browser)
        window.show_all()
        browser.load_uri(uri)
        windows[monitor] = window

    def remove_monitor(_, monitor):
        window = windows.pop(monitor, None)
        if window:
            window.destroy()

    def stop():
        Gtk.main_quit()
        return GLib.SOURCE_REMOVE

    display.connect("monitor-added", add_monitor)
    display.connect("monitor-removed", remove_monitor)
    for index in range(display.get_n_monitors()):
        add_monitor(display, display.get_monitor(index))
    for sig in (signal.SIGINT, signal.SIGTERM):
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, sig, stop)
    Gtk.main()


if __name__ == "__main__":
    launch()
