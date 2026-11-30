import _ from 'lodash';

import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { DEVMODE } from '../util.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// This is how long the user has to press the confirm button before it expires and deletes itself
const BUTTON_TIMEOUT = 1 * MINUTE;

// This is how long the users are timed out for and how long the "silence lock" lasts
const SILENCE_TIMEOUT = DEVMODE ? (1 * MINUTE) : (6 * HOUR);

const GENERAL_CHANNEL = 'general';

let silenceActive = false;

export const commands = [{
  // set up the slash command metadata
  command: new SlashCommandBuilder()
    .setName('silence')
    .setDescription('Silence yourself and another member. Only for emergencies. There will be consequences.')
    .addUserOption(option =>
      option.setName('target')
        .setDescription('The user to silence')
        .setRequired(true)
     ),
  execute: async (interaction) => {

    // Only allow a single silence to be active
    if (silenceActive) {
      await interaction.reply({
        content: 'A silence is already active, no more can be issued until the current one is resolved',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const initiator = interaction.member;
    const initiatorName =  initiator.user.username;

    const target = interaction.options.getMember('target');
    const targetName = target.user.username;

    console.log(`silence: ${initiatorName} has requested to silence ${targetName}`);

    // cannot silence yourself
    if (target.id === interaction.user.id) {
      await interaction.reply({
        content: 'You cannot silence yourself',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    // cannot silence a bot
    if (target.user.bot || target.user.system) {
      await interaction.reply({
        content: 'You cannot silence a bot',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    // the bot can only time out members below its own role who are not administrators
    if (!target.moderatable || !initiator.moderatable) {
      const who = !target.moderatable ? targetName : 'you';
      await interaction.reply({
        content: `Silence is not possible: the bot does not have permission to time out ${who}`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    // build the warning and button embed
    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('silence-confirm')
          .setLabel('I Understand The Seriousness of My Action - Confirm Silence')
          .setStyle(ButtonStyle.Danger)
      );

    const embed = new EmbedBuilder()
      .setColor(0xff0000)
      .setTitle(`Are you sure you want to silence ${targetName}?`)
      .setDescription(
        `Both you and ${targetName} will be silenced. This is a tool of last resort. Misuse will not be tolerated.`);

    // show the warning and confirmation button
    await interaction.reply({
      embeds: [embed],
      components: [row],
      flags: MessageFlags.Ephemeral,
    });

    // set up the collector that will act if the user confirms
    let confirmed = false;
    const filter = i => i.customId === 'silence-confirm' && i.user.id === interaction.user.id;
    const collector = interaction.channel.createMessageComponentCollector({ filter, time: BUTTON_TIMEOUT, max: 1 });

    collector.on('collect', async i => {
      try {
        console.log(`silence: ${initiatorName} has confirmed silence for ${targetName}`);

        confirmed = true;

        if (silenceActive) {
          await i.update({ content: 'A silence is already active.', components: [], embeds: [] });
          return;
        }
        silenceActive = true;

        // remove the button
        await i.update({ content: 'Silence has been confirmed.', components: [], embeds: [] });

        // silence the target first: if that fails nobody is left silenced on their own
        try {
          await target.timeout(SILENCE_TIMEOUT, `${i.member.user.username} used /silence on you`);
          await i.member.timeout(SILENCE_TIMEOUT, 'Used /silence');
        } catch (error) {
          console.error('silence: unable to apply timeouts:', error.message);
          silenceActive = false;
          // do not leave the target silenced on their own with no announcement
          await target.timeout(null, 'Silence could not be completed').catch(
            undoError => console.error('silence: unable to undo the target timeout:', undoError.message),
          );
          await i.followUp({
            content: `Silence failed, the bot could not apply the timeouts: ${error.message}`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        // notify the current channel
        const message = `
@everyone ${initiatorName} has silenced ${targetName} in <#${i.channel.id}>.

They are both timed out for ${_.round(SILENCE_TIMEOUT / HOUR)} hours and cannot interact on the server.

Using silence indicates something serious has gone down and we should meet up when possible to talk.
`;
        // release the active silence lock after SILENCE_TIMEOUT
        setTimeout(() => {
          silenceActive = false;
          console.log('The active silence has expired');
        }, SILENCE_TIMEOUT);

        // mentions are restricted bot-wide, this announcement is the one place @everyone is intended
        const announcement = { content: message, allowedMentions: { parse: ['everyone'] } };
        await i.channel.send(announcement);

        // notify the general/announcements/moderation channel
        const generalChannel = i.guild.channels.cache.find(c => c.name === GENERAL_CHANNEL);
        if (generalChannel && i.channel.id !== generalChannel.id) {
          await generalChannel.send(announcement);
        }
      } catch (error) {
        console.error('silence: error while confirming silence:', error);
      }
    });

    // Finally, if the user has not clicked in BUTTON_TIMEOUT, remove the button to prevent accidental clicks
    // in the future
    setTimeout(() => {
      if (!confirmed) {
        console.log('Silence confirmation has expired');
        console.log(`silence: ${initiatorName} has silence request has expired`);
        interaction.editReply({
          content: 'Silence confirmation has expired.',
          components: [],
          embeds: [],
        }).catch(error => console.error('silence: unable to expire the confirmation:', error.message));
      }
    }, BUTTON_TIMEOUT);
  },
}];

export default (client) => {
};
