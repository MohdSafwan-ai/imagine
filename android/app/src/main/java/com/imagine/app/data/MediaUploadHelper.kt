package com.imagine.app.data

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.ByteArrayOutputStream
import java.io.InputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

data class PreparedImage(
    val bytes: ByteArray,
    val mimeType: String,
    val fileName: String
)

data class ResolvedFileMeta(
    val fileName: String,
    val sizeBytes: Long,
    val mimeType: String
)

object MediaUploadHelper {
    private val httpClient = OkHttpClient()

    fun resolveFileMeta(context: Context, uri: Uri): ResolvedFileMeta {
        val resolver = context.contentResolver
        var fileName = "media_${System.currentTimeMillis()}"
        var sizeBytes = -1L
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (nameIdx >= 0) fileName = cursor.getString(nameIdx) ?: fileName
                if (sizeIdx >= 0) sizeBytes = cursor.getLong(sizeIdx)
            }
        }
        val mime = resolver.getType(uri) ?: "application/octet-stream"
        return ResolvedFileMeta(fileName = fileName, sizeBytes = sizeBytes, mimeType = mime)
    }

    suspend fun prepareImageBytes(
        context: Context,
        uri: Uri,
        maxDimension: Int,
        roundedSticker: Boolean = false
    ): PreparedImage? = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        val meta = resolveFileMeta(context, uri)
        val rawBytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: return@withContext null

        if (meta.mimeType == "image/gif" && rawBytes.size <= 5 * 1024 * 1024 && !roundedSticker) {
            return@withContext PreparedImage(rawBytes, "image/gif", meta.fileName.ifBlank { "photo.gif" })
        }

        val decoded = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size) ?: return@withContext null
        val longest = max(decoded.width, decoded.height).coerceAtLeast(1)
        val scale = min(1f, maxDimension.toFloat() / longest.toFloat())
        val targetW = max(64, (decoded.width * scale).roundToInt())
        val targetH = max(64, (decoded.height * scale).roundToInt())

        val scaled = if (targetW != decoded.width || targetH != decoded.height) {
            Bitmap.createScaledBitmap(decoded, targetW, targetH, true)
        } else {
            decoded
        }

        val outputBitmap = if (roundedSticker) {
            Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888).apply {
                val canvas = Canvas(this)
                val paint = Paint(Paint.ANTI_ALIAS_FLAG)
                val rect = RectF(0f, 0f, targetW.toFloat(), targetH.toFloat())
                val radius = min(targetW, targetH) * 0.14f
                canvas.drawRoundRect(rect, radius, radius, paint)
                paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
                canvas.drawBitmap(scaled, 0f, 0f, paint)
            }
        } else {
            scaled
        }

        val outStream = ByteArrayOutputStream()
        val format = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Bitmap.CompressFormat.WEBP_LOSSY
        } else {
            @Suppress("DEPRECATION")
            Bitmap.CompressFormat.WEBP
        }
        outputBitmap.compress(format, 86, outStream)
        val finalBytes = outStream.toByteArray()

        if (outputBitmap !== scaled) outputBitmap.recycle()
        if (scaled !== decoded) scaled.recycle()
        decoded.recycle()

        val base = meta.fileName.substringBeforeLast('.').ifBlank { "image" }
        PreparedImage(finalBytes, "image/webp", "$base.webp")
    }

    suspend fun saveImageUrlToGallery(context: Context, imageUrl: String): Boolean = withContext(Dispatchers.IO) {
        try {
            val req = Request.Builder().url(imageUrl).build()
            val bytes = httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@withContext false
                resp.body?.bytes() ?: return@withContext false
            }
            val resolver = context.contentResolver
            val fileName = "Imagine_${System.currentTimeMillis()}.jpg"
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/Imaginé")
                    put(MediaStore.Images.Media.IS_PENDING, 1)
                }
            }
            val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return@withContext false
            resolver.openOutputStream(uri)?.use { out ->
                out.write(bytes)
            } ?: return@withContext false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.clear()
                values.put(MediaStore.Images.Media.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    fun openVideoStream(context: Context, uri: Uri): InputStream? {
        return context.contentResolver.openInputStream(uri)
    }
}
