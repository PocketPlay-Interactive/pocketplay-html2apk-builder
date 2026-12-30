package com.mygame.thuthapcau;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        applySystemBars();
    }

    @Override
    public void onPause() {
        // BridgeActivity notifies plugins but does not pause WebView media.
        if (bridge != null) bridge.getWebView().onPause();
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (bridge != null) bridge.getWebView().onResume();
    }

    // Capacitor's SystemBars plugin shows the bars again while it starts, and full-screen ads can bring them back,
    // so the setting is applied again every time the window gets focus.
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applySystemBars();
    }

    // Hides the status bar and/or navigation bar according to res/values/system_bars.xml (set from the settings UI).
    private void applySystemBars() {
        boolean hideStatus = getResources().getBoolean(R.bool.hide_status_bar);
        boolean hideNav = getResources().getBoolean(R.bool.hide_navigation_bar);
        if (!hideStatus && !hideNav) return;   // nothing to change: leave the default behavior alone
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        // A swipe from the edge shows the hidden bar for a moment, then it hides again (game-style immersive mode)
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        if (hideStatus) c.hide(WindowInsetsCompat.Type.statusBars()); else c.show(WindowInsetsCompat.Type.statusBars());
        if (hideNav) c.hide(WindowInsetsCompat.Type.navigationBars()); else c.show(WindowInsetsCompat.Type.navigationBars());
    }
}
