package com.dukaanos.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

@CapacitorPlugin(name = "WhatsAppDirect")
public class WhatsAppDirectPlugin extends Plugin {

    private static final int MAX_BILL_BYTES = 5 * 1024 * 1024;

    private String normalizeWhatsAppDigits(String rawPhone) {
        if (rawPhone == null) return "";
        String digits = rawPhone.replaceAll("\\D+", "");
        if (digits.isEmpty()) return "";
        if (digits.length() == 10) {
            return "91" + digits;
        }
        if (digits.length() == 11 && digits.startsWith("0")) {
            return "91" + digits.substring(1);
        }
        return digits;
    }

    private String findWhatsAppPackage(Context ctx) {
        PackageManager pm = ctx.getPackageManager();
        for (String pkg : new String[]{"com.whatsapp", "com.whatsapp.w4b"}) {
            try {
                pm.getPackageInfo(pkg, 0);
                return pkg;
            } catch (PackageManager.NameNotFoundException ignored) {
                // Check next package
            }
        }
        return null;
    }

    private Uri savePngToCache(Context ctx, String base64Input) throws Exception {
        String cleanBase64 = base64Input;
        int commaIdx = base64Input.indexOf(',');
        if (commaIdx >= 0) {
            cleanBase64 = base64Input.substring(commaIdx + 1);
        }
        byte[] pngBytes = Base64.decode(cleanBase64, Base64.DEFAULT);
        if (pngBytes.length == 0 || pngBytes.length > MAX_BILL_BYTES) {
            throw new IllegalArgumentException("Invalid bill image size");
        }

        File billsDir = new File(ctx.getCacheDir(), "bills");
        if (!billsDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            billsDir.mkdirs();
        }
        File billFile = new File(billsDir, "dukaanos-bill.png");
        try (FileOutputStream fos = new FileOutputStream(billFile, false)) {
            fos.write(pngBytes);
            fos.flush();
        }
        return FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", billFile);
    }

    @PluginMethod
    public void openDirectChatWithBill(PluginCall call) {
        String rawPhone = call.getString("phone", "");
        String text = call.getString("text", "");
        String base64Input = call.getString("base64Png", "");

        String waDigits = normalizeWhatsAppDigits(rawPhone);
        if (waDigits.isEmpty()) {
            call.reject("Enter customer mobile number for direct chat");
            return;
        }

        try {
            Context ctx = getContext();
            boolean imageCopied = false;
            if (base64Input != null && !base64Input.trim().isEmpty()) {
                try {
                    Uri imgUri = savePngToCache(ctx, base64Input);
                    ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) {
                        cm.setPrimaryClip(ClipData.newUri(ctx.getContentResolver(), "DukaanOS Bill PNG", imgUri));
                        imageCopied = true;
                    }
                } catch (Exception ignored) {
                    // Proceed with direct text chat even if clipboard image copy fails
                }
            }

            String waPkg = findWhatsAppPackage(ctx);
            String encoded = Uri.encode(text != null ? text : "");
            Uri waDeepLink = Uri.parse("whatsapp://send?phone=" + waDigits + "&text=" + encoded);
            Intent intent = new Intent(Intent.ACTION_VIEW, waDeepLink);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (waPkg != null) {
                intent.setPackage(waPkg);
            }

            try {
                ctx.startActivity(intent);
            } catch (Exception primaryEx) {
                // Fallback to https://wa.me/ deep link
                Intent webWa = new Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("https://wa.me/" + waDigits + "?text=" + encoded)
                );
                webWa.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (waPkg != null) webWa.setPackage(waPkg);
                ctx.startActivity(webWa);
            }

            JSObject ret = new JSObject();
            ret.put("opened", true);
            ret.put("imageCopied", imageCopied);
            ret.put("digits", waDigits);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not open customer's WhatsApp chat: " + e.getMessage());
        }
    }

    @PluginMethod
    public void sendImageAndText(PluginCall call) {
        String base64Input = call.getString("base64Png", "");
        String rawPhone = call.getString("phone", "");
        String caption = call.getString("caption", "");

        if (base64Input == null || base64Input.trim().isEmpty()) {
            call.reject("Missing bill image data");
            return;
        }

        try {
            Context ctx = getContext();
            Uri uri = savePngToCache(ctx, base64Input);
            String waPkg = findWhatsAppPackage(ctx);
            String waDigits = normalizeWhatsAppDigits(rawPhone);

            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("image/png");
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            if (caption != null && !caption.isEmpty()) {
                intent.putExtra(Intent.EXTRA_TEXT, caption);
            }
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

            if (waPkg != null) {
                intent.setPackage(waPkg);
                if (!waDigits.isEmpty()) {
                    intent.putExtra("jid", waDigits + "@s.whatsapp.net");
                }
                try {
                    ctx.startActivity(intent);
                    JSObject ret = new JSObject();
                    ret.put("opened", true);
                    call.resolve(ret);
                    return;
                } catch (Exception ignored) {
                    intent.setPackage(null);
                    intent.removeExtra("jid");
                }
            }

            Intent chooser = Intent.createChooser(intent, "Send Bill Image via WhatsApp");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not share bill image: " + e.getMessage());
        }
    }

    @PluginMethod
    public void sendTextDirect(PluginCall call) {
        String rawPhone = call.getString("phone", "");
        String text = call.getString("text", "");

        if (text == null || text.trim().isEmpty()) {
            call.reject("Missing bill text");
            return;
        }

        try {
            Context ctx = getContext();
            String waDigits = normalizeWhatsAppDigits(rawPhone);
            String waPkg = findWhatsAppPackage(ctx);
            String encoded = Uri.encode(text);

            String url = !waDigits.isEmpty()
                ? "whatsapp://send?phone=" + waDigits + "&text=" + encoded
                : "https://wa.me/?text=" + encoded;

            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (waPkg != null) {
                intent.setPackage(waPkg);
            }

            try {
                ctx.startActivity(intent);
            } catch (Exception ignored) {
                intent.setData(Uri.parse(!waDigits.isEmpty()
                    ? "https://wa.me/" + waDigits + "?text=" + encoded
                    : "https://wa.me/?text=" + encoded));
                intent.setPackage(null);
                ctx.startActivity(intent);
            }

            JSObject ret = new JSObject();
            ret.put("opened", true);
            ret.put("directChat", !waDigits.isEmpty());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not open WhatsApp chat: " + e.getMessage());
        }
    }
}
