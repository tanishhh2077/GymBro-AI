package com.gymbroai.app;

import android.app.Activity;
import android.content.res.Configuration;
import android.util.TypedValue;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeAppearance")
public class NativeAppearancePlugin extends Plugin {
    private String currentTheme;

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
        return true;
    }
}
