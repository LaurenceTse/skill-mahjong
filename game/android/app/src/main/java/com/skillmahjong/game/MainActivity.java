package com.skillmahjong.game;

import android.app.UiModeManager;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Build;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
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
    private boolean tv = false;
    private String stickDir = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        UiModeManager ui = (UiModeManager) getSystemService(UI_MODE_SERVICE);
        tv = (ui != null && ui.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION)
            || getPackageManager().hasSystemFeature(PackageManager.FEATURE_LEANBACK);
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
        if (tv) {
            // 电视：留出 overscan 安全边（宽 3%、高 3.5%）
            int w = getResources().getDisplayMetrics().widthPixels, h = getResources().getDisplayMetrics().heightPixels;
            l = Math.max(l, Math.round(w * 0.03f)); r = Math.max(r, Math.round(w * 0.03f));
            t = Math.max(t, Math.round(h * 0.035f)); b = Math.max(b, Math.round(h * 0.035f));
        }
        String js = String.format(java.util.Locale.US,
            (tv ? "window.__tvMode&&window.__tvMode();" : "") + "(function(s){s.setProperty('--sa-l','%.1fpx');s.setProperty('--sa-t','%.1fpx');s.setProperty('--sa-r','%.1fpx');s.setProperty('--sa-b','%.1fpx');window.dispatchEvent(new Event('resize'));})(document.documentElement.style)",
            l / d, t / d, r / d, b / d);
        lastInsets = js;
        sendInsets();
    }

    /** 文档可能晚于 insets 回调加载：获得焦点 / 恢复时重发 */
    private void sendInsets() {
        if (lastInsets.isEmpty() || getBridge() == null || getBridge().getWebView() == null) return;
        final String js = lastInsets;
        // 电视上页面加载慢：多补发几次，保证进入电视模式 / 安全边生效
        for (int ms : new int[] { 300, 1500, 4000 })
            getBridge().getWebView().postDelayed(() -> getBridge().getWebView().evaluateJavascript(js, null), ms);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemBars();
            if (tv && lastInsets.isEmpty()) pushInsets(0, 0, 0, 0);
            sendInsets();
        }
    }

    /** 手柄按键 → 网页选择框：A/Start = 确定，B = 返回，L1/R1 = 左右（方向键与遥控器 OK 由 WebView 自己转成方向键 / Enter） */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        String k = null;
        switch (e.getKeyCode()) {
            case KeyEvent.KEYCODE_BUTTON_A: case KeyEvent.KEYCODE_BUTTON_START: case KeyEvent.KEYCODE_BUTTON_SELECT: k = "ok"; break;
            case KeyEvent.KEYCODE_BUTTON_B: k = "back"; break;
            case KeyEvent.KEYCODE_BUTTON_L1: k = "left"; break;
            case KeyEvent.KEYCODE_BUTTON_R1: k = "right"; break;
            default: break;
        }
        // 电视遥控器：方向键 / OK 由原生端直接转给选择框，不让 WebView 自己做焦点导航或滚动（之前左右键框不动）
        if (k == null && tv) {
            switch (e.getKeyCode()) {
                case KeyEvent.KEYCODE_DPAD_LEFT: k = "left"; break;
                case KeyEvent.KEYCODE_DPAD_RIGHT: k = "right"; break;
                case KeyEvent.KEYCODE_DPAD_UP: k = "up"; break;
                case KeyEvent.KEYCODE_DPAD_DOWN: k = "down"; break;
                case KeyEvent.KEYCODE_DPAD_CENTER: case KeyEvent.KEYCODE_ENTER: case KeyEvent.KEYCODE_NUMPAD_ENTER: k = "ok"; break;
                default: break;
            }
            if (k != null) {
                // 方向键按住可连发；确定键只认第一下
                if (e.getAction() == KeyEvent.ACTION_DOWN && (e.getRepeatCount() == 0 || (!k.equals("ok") && e.getRepeatCount() % 2 == 0))) sendKey(k);
                return true;
            }
        }
        if (k == null) return super.dispatchKeyEvent(e);
        if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) sendKey(k);
        return true;
    }

    /** 手柄左摇杆 / 十字键（HAT 轴）→ 方向 */
    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if ((e.getSource() & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK && e.getAction() == MotionEvent.ACTION_MOVE) {
            float x = e.getAxisValue(MotionEvent.AXIS_HAT_X), y = e.getAxisValue(MotionEvent.AXIS_HAT_Y);
            if (Math.abs(x) < 0.5f && Math.abs(y) < 0.5f) { x = e.getAxisValue(MotionEvent.AXIS_X); y = e.getAxisValue(MotionEvent.AXIS_Y); }
            String d = Math.abs(x) > Math.abs(y) ? (x > 0.6f ? "right" : x < -0.6f ? "left" : null) : (y > 0.6f ? "down" : y < -0.6f ? "up" : null);
            if (d != null && !d.equals(stickDir)) sendKey(d);
            stickDir = d;
            return true;
        }
        return super.dispatchGenericMotionEvent(e);
    }

    private void sendKey(String k) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        getBridge().getWebView().evaluateJavascript("window.__tvKey&&window.__tvKey('" + k + "')", null);
    }

    // 沉浸式全屏：隐藏状态栏与导航栏，边缘上滑临时呼出
    private void hideSystemBars() {
        View decor = getWindow().getDecorView();
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), decor);
        c.hide(WindowInsetsCompat.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }
}
