package com.onyou.fridgerecipe;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/** 앱 ↔ 위젯이 같이 쓰는 저장소 */
final class WidgetStore {
    private WidgetStore() {}
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("fridge_widget", Context.MODE_PRIVATE); }

    static JSONArray arr(Context c, String key) {
        try { return new JSONArray(prefs(c).getString(key, "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    static void put(Context c, String key, JSONArray a) { prefs(c).edit().putString(key, a.toString()).apply(); }

    /** 위젯에서 장보기 재료 추가: 화면용 목록 + 앱에 넘길 대기 목록 */
    static void addCart(Context c, String name) {
        JSONArray cart = arr(c, "cart");
        for (int i = 0; i < cart.length(); i++) if (name.equals(cart.optString(i))) return;
        JSONArray cart2 = new JSONArray();
        cart2.put(name);
        for (int i = 0; i < cart.length(); i++) cart2.put(cart.optString(i));
        put(c, "cart", cart2);
        JSONArray pend = arr(c, "pending");
        pend.put(name);
        put(c, "pending", pend);
        refresh(c);
    }

    static JSONObject recipe(Context c) {
        JSONArray r = arr(c, "recipes");
        if (r.length() == 0) return null;
        int i = prefs(c).getInt("idx", 0) % r.length();
        return r.optJSONObject(i);
    }

    static void next(Context c) {
        JSONArray r = arr(c, "recipes");
        int n = Math.max(1, r.length());
        prefs(c).edit().putInt("idx", (prefs(c).getInt("idx", 0) + 1) % n).apply();
    }

    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, FridgeWidget.class));
        if (ids.length == 0) return;
        Intent i = new Intent(c, FridgeWidget.class);
        i.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        i.putExtra("noRotate", true);
        c.sendBroadcast(i);
    }
}
