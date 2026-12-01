package com.lumaos.connect;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.Context;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Crisp Liquid Glass floating popup on smartphone:
 *   "Это вы? Компьютер [PC_NAME] пытается разблокироваться"
 *   [ Да · Разблокировать ]   [ Нет · Заблокировать всё ]
 */
public class UnlockPromptActivity extends Activity {
    private String baseUrl;
    private String pin;
    private String challengeId;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }
        getWindow().setBackgroundDrawableResource(android.R.color.transparent);

        baseUrl = getIntent().getStringExtra("base_url");
        pin = getIntent().getStringExtra("pin");
        challengeId = getIntent().getStringExtra("challenge_id");
        String pcName = getIntent().getStringExtra("pc_name");
        if (pcName == null || pcName.isEmpty()) pcName = "Luma OS PC";

        int dp = (int) getResources().getDisplayMetrics().density;

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(24 * dp, 24 * dp, 24 * dp, 22 * dp);
        GradientDrawable bg = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[]{Color.parseColor("#EE0B1426"), Color.parseColor("#F4070D1A")}
        );
        bg.setCornerRadius(28 * dp);
        bg.setStroke(2 * dp, Color.parseColor("#6638BDF8"));
        card.setBackground(bg);

        TextView badge = new TextView(this);
        badge.setText("LUMA ECOSYSTEM SHIELD");
        badge.setTextColor(Color.parseColor("#7DD3FC"));
        badge.setTextSize(10f);
        badge.setGravity(Gravity.CENTER);
        card.addView(badge);

        TextView title = new TextView(this);
        title.setText("Это вы?");
        title.setTextColor(Color.WHITE);
        title.setTextSize(24f);
        title.setPadding(0, 10 * dp, 0, 6 * dp);
        title.setGravity(Gravity.CENTER);
        card.addView(title);

        TextView desc = new TextView(this);
        desc.setText("Попытка разблокировки ПК «" + pcName + "».\nРазрешить доступ к компьютеру?");
        desc.setTextColor(Color.parseColor("#CBD5E1"));
        desc.setTextSize(14f);
        desc.setGravity(Gravity.CENTER);
        desc.setPadding(0, 0, 0, 22 * dp);
        card.addView(desc);

        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setLayoutParams(new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        ));

        Button btnNo = makePillButton("Нет · Блок", "#DC2626", "#991B1B", dp);
        LinearLayout.LayoutParams lp1 = new LinearLayout.LayoutParams(0, 50 * dp, 1f);
        lp1.rightMargin = 8 * dp;
        btnNo.setLayoutParams(lp1);
        btnNo.setOnClickListener(v -> sendDecision("deny"));

        Button btnYes = makePillButton("Да · Войти", "#10B981", "#047857", dp);
        LinearLayout.LayoutParams lp2 = new LinearLayout.LayoutParams(0, 50 * dp, 1f);
        lp2.leftMargin = 8 * dp;
        btnYes.setLayoutParams(lp2);
        btnYes.setOnClickListener(v -> sendDecision("approve"));

        row.addView(btnNo);
        row.addView(btnYes);
        card.addView(row);

        setContentView(card);
        if (getWindow() != null) {
            getWindow().setLayout(
                    (int) (getResources().getDisplayMetrics().widthPixels * 0.90f),
                    WindowManager.LayoutParams.WRAP_CONTENT
            );
        }
    }

    private Button makePillButton(String text, String c1, String c2, int dp) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextColor(Color.WHITE);
        b.setAllCaps(false);
        b.setTextSize(15f);
        GradientDrawable g = new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{Color.parseColor(c1), Color.parseColor(c2)}
        );
        g.setCornerRadius(16 * dp);
        b.setBackground(g);
        return b;
    }

    private void sendDecision(final String decision) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(UnlockGuardService.NOTIF_PROMPT_ID);
        new Thread(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("challenge_id", challengeId == null ? "" : challengeId);
                body.put("decision", decision);
                body.put("device_name", Build.MODEL);
                byte[] bytes = body.toString().getBytes("UTF-8");

                HttpURLConnection conn = (HttpURLConnection) new URL(baseUrl + "/api/connect2/unlock-challenge/respond?pin=" + pin).openConnection();
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setConnectTimeout(4000);
                conn.setReadTimeout(4000);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("X-Oxygen-PIN", pin);
                OutputStream os = conn.getOutputStream();
                os.write(bytes);
                os.flush();
                os.close();
                conn.getResponseCode();
                conn.disconnect();
            } catch (Throwable ignored) {}
            runOnUiThread(() -> {
                Toast.makeText(
                        this,
                        "approve".equals(decision) ? "ПК разблокирован!" : "Доступ к ПК полностью заблокирован!",
                        Toast.LENGTH_SHORT
                ).show();
                finish();
            });
        }).start();
    }
}
