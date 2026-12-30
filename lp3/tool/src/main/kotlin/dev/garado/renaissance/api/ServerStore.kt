package dev.garado.renaissance.api

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

// server url + token, in the tool's private datastore
class ServerStore(private val dataStore: DataStore<Preferences>) {
    val config: Flow<ServerConfig?> = dataStore.data.map { prefs ->
        val url = prefs[URL]
        val token = prefs[TOKEN]
        if (url != null && token != null) ServerConfig(url, token) else null
    }

    suspend fun save(config: ServerConfig) {
        dataStore.edit {
            it[URL] = config.url
            it[TOKEN] = config.token
        }
    }

    suspend fun clear() {
        dataStore.edit {
            it.remove(URL)
            it.remove(TOKEN)
        }
    }

    private companion object {
        val URL = stringPreferencesKey("server_url")
        val TOKEN = stringPreferencesKey("server_token")
    }
}
