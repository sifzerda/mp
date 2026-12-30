package expo.modules.musicartwork

import android.content.Context
import android.content.ContentUris
import android.os.Build
import android.provider.MediaStore
import java.io.File

internal object MusicFolderResolver {
  /* -------------------- MUSIC FOLDERS -------------------- */

 fun getMusicFolders(
    context: Context
  ): Map<String, Map<String, String>> {

    val folders = mutableMapOf<String, Map<String, String>>()

    val volumes = if (
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
    ) {
      MediaStore.getExternalVolumeNames(context)
    } else {
      setOf("external")
    }

    val pathColumn = if (
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
    ) {
      MediaStore.MediaColumns.RELATIVE_PATH
    } else {
      MediaStore.MediaColumns.DATA
    }

    val projection = arrayOf(
      MediaStore.Audio.Media._ID,
      pathColumn
    )

    for (volume in volumes) {

      val collection =
        MediaStore.Audio.Media.getContentUri(volume)

      context.contentResolver.query(
        collection,
        projection,
        null,
        null,
        null
      )?.use { cursor ->

        val idIndex = cursor.getColumnIndexOrThrow(
          MediaStore.Audio.Media._ID
        )

        val pathIndex = cursor.getColumnIndexOrThrow(
          pathColumn
        )

        while (cursor.moveToNext()) {

          val id = cursor.getLong(idIndex)

          val rawPath = cursor.getString(pathIndex)
            ?: continue

          val folderPath = if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
          ) {
            rawPath.trimEnd('/')
          } else {
            File(rawPath).parent ?: continue
          }

          val folderName = folderPath
            .substringAfterLast('/')
            .ifBlank { "Root" }

          val metadata = mapOf(
            "folderId" to "$volume:$folderPath",
            "folderName" to folderName,
            "folderPath" to folderPath,
            "folderVolume" to volume
          )

          val uri = ContentUris.withAppendedId(
            collection,
            id
          ).toString()

          folders[uri] = metadata

          if (volume == "external_primary") {
            val externalUri = ContentUris.withAppendedId(
              MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
              id
            ).toString()

            folders[externalUri] = metadata
          }
        }
      }
    }

    return folders
  }

}
