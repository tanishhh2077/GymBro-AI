package com.gymbroai.app;

import android.app.Activity;
import android.content.Context;
import android.content.res.Configuration;
import android.util.TypedValue;
import android.webkit.JavascriptInterface;
import android.view.ContextThemeWrapper;
import com.getcapacitor.Plugin;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeAppearance")
public class NativeAppearancePlugin extends Plugin {
    private static final String PREFERENCES = "gymbro-appearance";
    private static final String PREFERENCE = "preference";
    private String currentTheme;
    private volatile String startupPreference;

    @Override
    public void load() {
        try {
            String saved = getContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
                .getString(PREFERENCE, null);
            startupPreference = saved == null ? null :
                ("light".equals(saved) || "dark".equals(saved) ? saved : "system");
        } catch (RuntimeException error) {
            // The asynchronous read still reports storage failures to the UI.
            startupPreference = null;
        }
        // Capacitor loads plugins before navigating the WebView. Expose only
        // this bounded enum snapshot: no disk access, writes or other app data.
        getBridge().getWebView().addJavascriptInterface(new StartupAppearance(), "GymBroAppearance");
        if (startupPreference != null) {
            String theme = startupPreference;
            if ("system".equals(theme)) {
                int night = getContext().getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
                theme = night == Configuration.UI_MODE_NIGHT_YES ? "dark" : "light";
            }
            // Capacitor sets its configured backdrop before loading plugins.
            // Resolve our overlay without changing the Activity's bar styling.
            ContextThemeWrapper colors = new ContextThemeWrapper(getContext(),
                "light".equals(theme) ? R.style.GymBroSystemBarsLight : R.style.GymBroSystemBarsDark);
            TypedValue color = new TypedValue();
            if (colors.getTheme().resolveAttribute(android.R.attr.windowBackground, color, true)
                && color.type >= TypedValue.TYPE_FIRST_COLOR_INT && color.type <= TypedValue.TYPE_LAST_COLOR_INT) {
                getBridge().getWebView().setBackgroundColor(color.data);
            }
        }
    }

    public final class StartupAppearance {
        @JavascriptInterface
        public String getPreference() {
            return startupPreference;
        }
    }

    @PluginMethod
    public void getPreference(PluginCall call) {
        try {
            String preference = getContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
                .getString(PREFERENCE, null);
            JSObject result = new JSObject();
            result.put("preference", preference == null ? org.json.JSONObject.NULL : preference);
            call.resolve(result);
        } catch (RuntimeException error) {
            call.reject("Device appearance could not be read.", error);
        }
    }

    @PluginMethod
    public void setPreference(PluginCall call) {
        String preference = call.getString("preference");
        if (!"system".equals(preference) && !"light".equals(preference) && !"dark".equals(preference)) {
            call.reject("Choose system, light or dark appearance.");
            return;
        }
        try {
            // Capacitor invokes plugin methods on its worker handler. commit()
            // acknowledges disk persistence; apply() and WebView localStorage
            // acknowledge memory early and can lose a force-stopped change.
            boolean saved = getContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
                .edit().putString(PREFERENCE, preference).commit();
            if (!saved) call.reject("Device appearance could not be saved.");
            else {
                startupPreference = preference;
                call.resolve();
            }
        } catch (RuntimeException error) {
            call.reject("Device appearance could not be saved.", error);
        }
    }

    @PluginMethod
    public void setTheme(PluginCall call) {
        String theme = call.getString("theme");
        if (!"light".equals(theme) && !"dark".equals(theme)) {
            call.reject("Choose light or dark appearance.");
            return;
        }
        getBridge().executeOnMainThread(() -> {
            if (!applyTheme(theme)) {
                call.reject("Native appearance is unavailable while the activity is closing.");
                return;
            }
            currentTheme = theme;
            call.resolve();
        });
    }

    @Override
    protected void handleOnConfigurationChanged(Configuration configuration) {
        // AppCompat can reapply its base theme when configuration changes.
        if (currentTheme != null) applyTheme(currentTheme);
    }

    private boolean applyTheme(String theme) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) return false;
        activity.getTheme().applyStyle(
            "light".equals(theme) ? R.style.GymBroSystemBarsLight : R.style.GymBroSystemBarsDark,
            true
        );
        TypedValue color = new TypedValue();
        if (!activity.getTheme().resolveAttribute(android.R.attr.windowBackground, color, true)
            || color.type < TypedValue.TYPE_FIRST_COLOR_INT || color.type > TypedValue.TYPE_LAST_COLOR_INT) return false;
        // Older WebViews reserve native padding outside the page's CSS background.
        activity.getWindow().getDecorView().setBackgroundColor(color.data);
        getBridge().getWebView().setBackgroundColor(color.data);
        return true;
    }
}
