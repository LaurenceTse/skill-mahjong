package com.skillmahjong.game;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private String lastInsets = "";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // 全面屏：内容画进刘海/挖孔区，由网页侧按 --sa-* 安全区自行避让
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        hideSystemBars();
        View decor = getWindow().getDecorView();
        ViewCompat.setOnApplyWindowInsetsListener(decor, (v, insets) -> {
            Insets cut = insets.getInsets(WindowInsetsCompat.Type.displayCutout());
            pushInsets(cut.left, cut.top, cut.right, cut.bottom);
            return ViewCompat.onApplyWindowInsets(v, insets);
        });
    }

    /** 把挖孔安全区（CSS px）写入 :root 的 --sa-l/top/right/bottom */
    private void pushInsets(int l, int t, int r, int b) {
        float d = getResources().getDisplayMetrics().density;
        String js = String.format(java.util.Locale.US,
            "(function(s){s.setProperty('--sa-l','%.1fpx');s.setProperty('--sa-t','%.1fpx');s.setProperty('--sa-r','%.1fpx');s.setProperty('--sa-b','%.1fpx');window.dispatchEvent(new Event('resize'));})(document.documentElement.style)",
            l / d, t / d, r / d, b / d);
        if (js.equals(lastInsets) || getBridge() == null || getBridge().getWebView() == null) return;
        lastInsets = js;
        getBridge().getWebView().post(() -> getBridge().getWebView().evaluateJavascript(js, null));
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    // 沉浸式全屏：隐藏状态栏与导航栏，边缘上滑临时呼出
    private void hideSystemBars() {
        View decor = getWindow().getDecorView();
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), decor);
        c.hide(WindowInsetsCompat.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }
}
