package com.mercury.remote.data.storage

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.mercury.remote.data.model.DeviceProfile
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

private val Context.mercuryDataStore: DataStore<Preferences> by preferencesDataStore(name = "mercury_prefs")

class DevicePreferences(private val context: Context) {
    private val json = Json { ignoreUnknownKeys = true }
    private val devicesKey = stringPreferencesKey("devices_json")
    private val selectedIdKey = stringPreferencesKey("selected_device_id")

    val devicesFlow: Flow<List<DeviceProfile>> = context.mercuryDataStore.data.map { prefs ->
        val raw = prefs[devicesKey] ?: return@map emptyList()
        runCatching { json.decodeFromString<List<DeviceProfile>>(raw) }.getOrDefault(emptyList())
    }

    val selectedDeviceIdFlow: Flow<String?> = context.mercuryDataStore.data.map { prefs ->
        prefs[selectedIdKey]
    }

    suspend fun saveDevice(profile: DeviceProfile) {
        context.mercuryDataStore.edit { prefs ->
            val current = prefs[devicesKey]
                ?.let { runCatching { json.decodeFromString<List<DeviceProfile>>(it) }.getOrNull() }
                .orEmpty()
                .toMutableList()
            val existingIdx = current.indexOfFirst { it.id == profile.id }
            if (existingIdx >= 0) {
                current[existingIdx] = profile
            } else {
                current.add(profile)
            }
            prefs[devicesKey] = json.encodeToString(current)
            prefs[selectedIdKey] = profile.id
        }
    }

    suspend fun deleteDevice(id: String) {
        context.mercuryDataStore.edit { prefs ->
            val current = prefs[devicesKey]
                ?.let { runCatching { json.decodeFromString<List<DeviceProfile>>(it) }.getOrNull() }
                .orEmpty()
                .filterNot { it.id == id }
            prefs[devicesKey] = json.encodeToString(current)
            if (prefs[selectedIdKey] == id) {
                prefs[selectedIdKey] = current.firstOrNull()?.id ?: ""
            }
        }
    }

    suspend fun selectDevice(id: String) {
        context.mercuryDataStore.edit { prefs ->
            prefs[selectedIdKey] = id
        }
    }
}
