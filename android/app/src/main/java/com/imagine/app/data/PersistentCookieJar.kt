package com.imagine.app.data

import android.content.Context
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import org.json.JSONArray
import org.json.JSONObject

class PersistentCookieJar(context: Context) : CookieJar {
    private val prefs = context.getSharedPreferences("imagine_cookies_prefs", Context.MODE_PRIVATE)
    private val lock = Any()
    private val store = mutableMapOf<String, MutableMap<String, Cookie>>()

    init {
        loadFromPrefs()
    }

    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        synchronized(lock) {
            val hostKey = url.host.lowercase()
            val bucket = store.getOrPut(hostKey) { mutableMapOf() }
            val now = System.currentTimeMillis()
            for (cookie in cookies) {
                if (cookie.expiresAt <= now) {
                    bucket.remove(cookie.name)
                } else {
                    bucket[cookie.name] = cookie
                }
            }
            persistToPrefs()
        }
    }

    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        synchronized(lock) {
            val now = System.currentTimeMillis()
            val matching = mutableListOf<Cookie>()
            val expiredHosts = mutableListOf<String>()
            for ((host, bucket) in store) {
                val iter = bucket.entries.iterator()
                while (iter.hasNext()) {
                    val entry = iter.next()
                    if (entry.value.expiresAt <= now) {
                        iter.remove()
                    } else if (entry.value.matches(url)) {
                        matching.add(entry.value)
                    }
                }
                if (bucket.isEmpty()) {
                    expiredHosts.add(host)
                }
            }
            for (h in expiredHosts) {
                store.remove(h)
            }
            if (expiredHosts.isNotEmpty()) {
                persistToPrefs()
            }
            return matching
        }
    }

    fun clearAll() {
        synchronized(lock) {
            store.clear()
            prefs.edit().remove("cookies_json").apply()
        }
    }

    private fun persistToPrefs() {
        val arr = JSONArray()
        for (bucket in store.values) {
            for (c in bucket.values) {
                arr.put(
                    JSONObject().apply {
                        put("name", c.name)
                        put("value", c.value)
                        put("expiresAt", c.expiresAt)
                        put("domain", c.domain)
                        put("path", c.path)
                        put("secure", c.secure)
                        put("httpOnly", c.httpOnly)
                        put("hostOnly", c.hostOnly)
                    }
                )
            }
        }
        prefs.edit().putString("cookies_json", arr.toString()).apply()
    }

    private fun loadFromPrefs() {
        val raw = prefs.getString("cookies_json", null) ?: return
        val now = System.currentTimeMillis()
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val exp = obj.optLong("expiresAt", 0L)
                if (exp <= now) continue
                val domain = obj.optString("domain", "")
                val name = obj.optString("name", "")
                val value = obj.optString("value", "")
                if (domain.isBlank() || name.isBlank()) continue
                val builder = Cookie.Builder()
                    .name(name)
                    .value(value)
                    .expiresAt(exp)
                    .path(obj.optString("path", "/"))
                if (obj.optBoolean("hostOnly", false)) {
                    builder.hostOnlyDomain(domain)
                } else {
                    builder.domain(domain)
                }
                if (obj.optBoolean("secure", true)) builder.secure()
                if (obj.optBoolean("httpOnly", false)) builder.httpOnly()
                val cookie = builder.build()
                store.getOrPut(domain.lowercase()) { mutableMapOf() }[name] = cookie
            }
        } catch (_: Exception) {
            store.clear()
        }
    }
}
