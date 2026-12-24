package com.dukaanos.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "SecureStorage")
public class SecureStoragePlugin extends Plugin {

    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "DukaanOS_Auth_Key_v1";
    private static final String PREFS_NAME = "dukanos_secure_prefs";
    private static final String KEY_CIPHER = "auth_token_enc";
    private static final String KEY_IV = "auth_token_iv";
    private static final int GCM_TAG_LEN = 128;

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE);
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            KeyStore.Entry entry = ks.getEntry(KEY_ALIAS, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
        }
        KeyGenerator keyGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
        keyGen.init(
            new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return keyGen.generateKey();
    }

    @PluginMethod
    public void setToken(PluginCall call) {
        String value = call.getString("value", "");
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (value == null || value.trim().isEmpty()) {
            prefs.edit().remove(KEY_CIPHER).remove(KEY_IV).apply();
            call.resolve();
            return;
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
            byte[] iv = cipher.getIV();
            byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            prefs.edit()
                .putString(KEY_CIPHER, Base64.encodeToString(encrypted, Base64.NO_WRAP))
                .putString(KEY_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                .apply();
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to encrypt token: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getToken(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String encStr = prefs.getString(KEY_CIPHER, null);
        String ivStr = prefs.getString(KEY_IV, null);
        JSObject ret = new JSObject();
        if (encStr == null || ivStr == null) {
            ret.put("value", "");
            call.resolve(ret);
            return;
        }
        try {
            byte[] iv = Base64.decode(ivStr, Base64.NO_WRAP);
            byte[] encrypted = Base64.decode(encStr, Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), new GCMParameterSpec(GCM_TAG_LEN, iv));
            String plain = new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
            ret.put("value", plain);
            call.resolve(ret);
        } catch (Exception e) {
            prefs.edit().remove(KEY_CIPHER).remove(KEY_IV).apply();
            ret.put("value", "");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void clearToken(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().remove(KEY_CIPHER).remove(KEY_IV).apply();
        call.resolve();
    }
}
