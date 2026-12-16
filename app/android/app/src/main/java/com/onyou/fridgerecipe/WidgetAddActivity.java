package com.onyou.fridgerecipe;

import android.app.Activity;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.Toast;

/** 위젯의 "+ 장보기"를 누르면 뜨는 작은 입력 창 */
public class WidgetAddActivity extends Activity {
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        setContentView(R.layout.widget_add);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE);
        setFinishOnTouchOutside(true);
        EditText input = findViewById(R.id.a_input);
        Button ok = findViewById(R.id.a_ok);
        Button cancel = findViewById(R.id.a_cancel);
        ok.setOnClickListener(x -> save(input));
        cancel.setOnClickListener(x -> finish());
        input.setOnEditorActionListener((tv, id, ev) -> {
            if (id == EditorInfo.IME_ACTION_DONE || (ev != null && ev.getKeyCode() == KeyEvent.KEYCODE_ENTER)) { save(input); return true; }
            return false;
        });
        input.requestFocus();
    }

    private void save(EditText input) {
        String text = input.getText().toString();
        int n = 0;
        for (String s : text.split("[,，、\\n]+")) {
            String t = s.trim();
            if (t.isEmpty()) continue;
            WidgetStore.addCart(this, t);
            n++;
        }
        if (n > 0) Toast.makeText(this, n + "가지를 장보기에 담았어요", Toast.LENGTH_SHORT).show();
        finish();
    }
}
