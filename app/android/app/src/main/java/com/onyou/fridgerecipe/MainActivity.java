package com.onyou.fridgerecipe;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    public void onResume() {
        super.onResume();
        // 위젯에서 담은 장보기 재료·누른 레시피를 앱에 알려요
        if (getBridge() != null) getBridge().triggerDocumentJSEvent("widgetsync");
    }
}
