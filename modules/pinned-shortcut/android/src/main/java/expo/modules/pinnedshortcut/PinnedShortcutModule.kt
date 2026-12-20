package expo.modules.pinnedshortcut

import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.Build
import android.os.PersistableBundle
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Puts a shortcut of its own on the phone's home screen. Android asks the user
 * to confirm. The intent has the shape expo-quick-actions reads, so a tap on
 * the icon arrives in JavaScript like any other app shortcut.
 */
class PinnedShortcutModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun manager(): ShortcutManager? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.getSystemService(ShortcutManager::class.java) else null

  override fun definition() = ModuleDefinition {
    Name("PinnedShortcut")

    Function("isSupported") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager()?.isRequestPinShortcutSupported == true
    }

    AsyncFunction("pin") { section: String, title: String, icon: String ->
      val shortcuts = manager()
      val activity = appContext.currentActivity
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || shortcuts == null || activity == null) {
        return@AsyncFunction false
      }

      val data = PersistableBundle().apply {
        putString("id", section)
        putString("title", title)
        putPersistableBundle("params", PersistableBundle().apply { putString("section", section) })
      }
      val intent = Intent(context, activity::class.java)
        .setAction("expo.modules.quickactions.SHORTCUT")
        .putExtra("shortcut_data", data)

      val builder = ShortcutInfo.Builder(context, "pin_$section")
        .setShortLabel(title)
        .setLongLabel(title)
        .setIntent(intent)
      val res = context.resources.getIdentifier(icon, "mipmap", context.packageName)
      if (res != 0) builder.setIcon(Icon.createWithResource(context, res))

      shortcuts.requestPinShortcut(builder.build(), null)
    }
  }
}
