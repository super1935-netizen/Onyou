package com.onyou.fridgerecipe;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/** 홈 화면 위젯: 추천 레시피가 돌아가며 나오고, 장보기 재료를 바로 담아요 */
public class FridgeWidget extends AppWidgetProvider {
    static final String NEXT = "com.onyou.fridgerecipe.WIDGET_NEXT";
    static final String OPEN = "com.onyou.fridgerecipe.WIDGET_OPEN";
    static final int FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        if (NEXT.equals(a)) {
            WidgetStore.next(c);
            draw(c);
            return;
        }
        if (OPEN.equals(a)) {
            JSONObject r = WidgetStore.recipe(c);
            if (r != null) WidgetStore.prefs(c).edit().putString("open", r.optString("id")).apply();
            Intent app = new Intent(c, MainActivity.class);
            app.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            c.startActivity(app);
            return;
        }
        // 주기적 업데이트(30분)마다 다음 레시피로 넘겨요. 앱이 갱신을 요청한 경우는 그대로 둬요.
        if (AppWidgetManager.ACTION_APPWIDGET_UPDATE.equals(a) && !intent.getBooleanExtra("noRotate", false)) {
            WidgetStore.next(c);
        }
        super.onReceive(c, intent);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) m.updateAppWidget(id, views(c));
    }

    static void draw(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, FridgeWidget.class))) m.updateAppWidget(id, views(c));
    }

    static PendingIntent self(Context c, String action, int code) {
        Intent i = new Intent(c, FridgeWidget.class);
        i.setAction(action);
        return PendingIntent.getBroadcast(c, code, i, FLAGS);
    }

    static RemoteViews views(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_fridge);
        v.setTextViewText(R.id.w_label, WidgetStore.prefs(c).getString("title", "오늘의 추천"));

        JSONObject r = WidgetStore.recipe(c);
        JSONArray all = WidgetStore.arr(c, "recipes");
        if (r == null) {
            v.setTextViewText(R.id.w_recipe, "앱을 한 번 열어주세요");
            v.setTextViewText(R.id.w_sub, "냉장고 재료로 만들 요리를 골라 드려요");
            v.setViewVisibility(R.id.w_next, View.GONE);
        } else {
            int idx = WidgetStore.prefs(c).getInt("idx", 0) % all.length() + 1;
            v.setTextViewText(R.id.w_recipe, r.optString("e", "🍳") + " " + r.optString("name"));
            v.setTextViewText(R.id.w_sub, r.optString("sub") + "  ·  " + idx + "/" + all.length());
            v.setViewVisibility(R.id.w_next, all.length() > 1 ? View.VISIBLE : View.GONE);
        }

        JSONArray cart = WidgetStore.arr(c, "cart");
        if (cart.length() == 0) {
            v.setTextViewText(R.id.w_cart, "장보기 목록이 비어 있어요");
        } else {
            StringBuilder sb = new StringBuilder("🛒 " + cart.length() + "개  ");
            for (int i = 0; i < Math.min(cart.length(), 6); i++) { if (i > 0) sb.append(", "); sb.append(cart.optString(i)); }
            if (cart.length() > 6) sb.append(" …");
            v.setTextViewText(R.id.w_cart, sb.toString());
        }

        v.setOnClickPendingIntent(R.id.w_next, self(c, NEXT, 1));
        v.setOnClickPendingIntent(R.id.w_recipe_box, self(c, OPEN, 2));
        Intent add = new Intent(c, WidgetAddActivity.class);
        add.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        v.setOnClickPendingIntent(R.id.w_add, PendingIntent.getActivity(c, 3, add, FLAGS));
        Intent app = new Intent(c, MainActivity.class);
        v.setOnClickPendingIntent(R.id.w_cart, PendingIntent.getActivity(c, 4, app, FLAGS));
        return v;
    }
}
