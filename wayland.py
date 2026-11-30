"""Run the extracted Miqat wallpaper on a Wayland layer-shell desktop."""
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
    sys.exit(f"Miqat needs PyGObject, Pycairo, GTK 3, gtk-layer-shell and WebKit2GTK 4.1.\n{error}")


def launch():
    ready, _ = Gtk.init_check(None)
    if not ready or not GtkLayerShell.is_supported():
        sys.exit("Start Miqat inside a Wayland session with layer-shell support, such as Hyprland or Sway.")

    root = Path(__file__).resolve().parent
    # Source tree and exported package have different HTML entry-point names.
    entry = root / "wallpaper.html" if (root / "wallpaper.html").exists() else root / "index.html"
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
        window.add(browser)
        window.show_all()
        browser.load_uri(entry.as_uri())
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
