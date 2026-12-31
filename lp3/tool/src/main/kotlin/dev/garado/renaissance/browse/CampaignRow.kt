package dev.garado.renaissance.browse

import dev.garado.renaissance.ui.TightLineHeight
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.gridUnitsAsDp
import com.thelightphone.sdk.ui.lightClickable
import dev.garado.renaissance.R
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.ui.InlineIcon
import dev.garado.renaissance.ui.MetaLine

@Composable
fun CampaignRow(campaign: Campaign, meta: CampaignMeta, onClick: () -> Unit) {
    val copy = LightThemeTokens.typography.copy
    val gap = 0.25f.gridUnitsAsDp()

    Column(modifier = Modifier.fillMaxWidth().lightClickable(onClick = onClick)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            LightText(
                text = campaign.name,
                variant = LightTextVariant.Copy,
                lineHeight = TightLineHeight,
                lighten = campaign.dormant,
                modifier = Modifier.weight(1f, fill = false),
            )
            if (campaign.blocked) {
                InlineIcon(R.drawable.ic_blocked, copy, Modifier.padding(start = gap), contentDescription = "Blocked")
            }
            if (campaign.dormant) {
                InlineIcon(R.drawable.ic_dormant, copy, Modifier.padding(start = gap), lighten = true, contentDescription = "Dormant")
            }
        }
        MetaLine(meta.progress, meta.parts)
    }
}
