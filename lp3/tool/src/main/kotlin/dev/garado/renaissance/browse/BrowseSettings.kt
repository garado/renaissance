package dev.garado.renaissance.browse

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

// in the order the view choice shows them
enum class BrowseView(val label: String) {
    FRONTS("Fronts"),
    CAMPAIGNS("Campaigns"),
}

// browse tab options, in the tool's private datastore
class BrowseSettingsStore(private val dataStore: DataStore<Preferences>) {
    val view: Flow<BrowseView> = dataStore.data.map { prefs ->
        BrowseView.entries.firstOrNull { it.name == prefs[VIEW] } ?: BrowseView.CAMPAIGNS
    }

    suspend fun setView(view: BrowseView) {
        dataStore.edit { it[VIEW] = view.name }
    }

    private companion object {
        // stored under its old name so the saved choice survives the rename
        val VIEW = stringPreferencesKey("home_view")
    }
}
