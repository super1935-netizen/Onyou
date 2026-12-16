package com.onyou.fridgerecipe;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

@CapacitorPlugin(name = "Widget")
public class WidgetPlugin extends Plugin {

    /** 앱이 추천 레시피와 장보기 목록을 위젯에 넘겨요 */
    @PluginMethod
    public void update(PluginCall call) {
        JSONArray recipes = call.getArray("recipes", new JSArray());
        JSONArray cart = call.getArray("cart", new JSArray());
        String title = call.getString("title", "오늘의 추천");
        WidgetStore.prefs(getContext()).edit()
            .putString("recipes", recipes.toString())
            .putString("cart", cart.toString())
            .putString("title", title)
            .apply();
        WidgetStore.refresh(getContext());
        call.resolve();
    }

    /** 위젯에서 담은 재료와 누른 레시피를 앱이 가져가요 */
    @PluginMethod
    public void take(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("pending", WidgetStore.arr(getContext(), "pending"));
        ret.put("open", WidgetStore.prefs(getContext()).getString("open", ""));
        WidgetStore.prefs(getContext()).edit().putString("pending", "[]").remove("open").apply();
        call.resolve(ret);
    }
}
