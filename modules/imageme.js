import Discord, { Events, MessageFlags, SlashCommandBuilder } from 'discord.js';
import _ from 'lodash';
import { getChurchybotCommand } from '../util.js';
import { IMAGE_SEARCH_ENABLED, searchImages } from '../image-search.js';

const SPOILER_CHANNELS = [
];

const COLLAPSE_SHIFT_CHANNEL = 'image-me-roulette';

const lastChannelImageMessage  = {};

let collapseChannel;

const makeEmbed = (searchText, imageUrl) => {
  return new Discord.EmbedBuilder()
    .setTitle(searchText)
    .setURL(imageUrl)
    .setImage(imageUrl);
};

const replyWithImage = async (responder, { text, num = 1, animate = false, spoiler = false }) => {
  let deferred = false;
  if (responder.deferReply) {
    // if called from a slash command since it might take longer than 3 seconds
    await responder.deferReply();
    deferred = true;
  } else if (responder.sendTyping) {
    responder.sendTyping();
  } else if (responder.channel.sendTyping) {
    responder.channel.sendTyping();
  }

  // editReply for deferred slash commands, a normal reply for messages
  const respond = (...args) => (deferred ? responder.editReply(...args) : responder.reply(...args));

  let results;
  try {
    results = await searchImages(text, { num, animated: animate });
  } catch (error) {
    console.error('imageme:', error.message);
    await respond(`**Error:** ${error.message}`);
    return;
  }

  if (results.length === 0) {
    await respond(`No ${animate ? 'animated ' : ''}images found for "${text}"`);
    return;
  }

  const channelName = _.toLower(responder.channel?.name);
  let canCollapse = channelName !== COLLAPSE_SHIFT_CHANNEL;

  // send the images one at a time, in order
  for (const [i, imageUrl] of results.entries()) {
    let sentMessage;
    let fn = (...args) => responder.reply(...args);
    if (i === 0 && deferred) {
      fn = (...args) => responder.editReply(...args);
    } else if (i > 0 && responder.followUp) {
      // have to use followUp for interactions for (n+1)th message
      fn = (...args) => responder.followUp(...args);
    }
    if (spoiler) {
      sentMessage = await fn(`|| ${imageUrl} ||`);
    } else {
      const embed = makeEmbed(text, imageUrl);
      sentMessage = await fn({ embeds: [ embed ] });
    }

    if (canCollapse) {
      lastChannelImageMessage[channelName] = sentMessage;
    }
  }
};

// Moves the channel's most recent image to the collapse channel. Returns { ok, text } describing the outcome;
// the caller is responsible for replying.
const collapse = async (responder) => {
  const channelName = _.toLower(responder.channel?.name);
  const lastMessage = lastChannelImageMessage[channelName];
  if (channelName === COLLAPSE_SHIFT_CHANNEL) {
    return { ok: false, text: 'Cannot collapse in this channel' };
  }
  if (!collapseChannel) {
    return { ok: false, text: `Cannot collapse: there is no #${COLLAPSE_SHIFT_CHANNEL} channel` };
  }
  if (!lastMessage) {
    console.log(`imageme: ${channelName}: Nothing in MRU image channel history`);
    return { ok: false, text: 'Nothing to collapse (most recent already collapsed or nothing in memory)' };
  }

  console.log(`imageme: ${channelName}: Collapsed last image`);
  lastChannelImageMessage[channelName] = null;
  await collapseChannel.send(`Image collapsed from ${channelName}:`);
  const collapseText = `Collapsed and moved to #${COLLAPSE_SHIFT_CHANNEL}`;
  if (lastMessage.content) {
    await collapseChannel.send(lastMessage.content);
    await lastMessage.edit(collapseText);
  } else if (lastMessage.embeds.length > 0) {
    const prevEmbed = lastMessage.embeds[0];
    await collapseChannel.send({ embeds: [prevEmbed] });
    const collapsedEmbed = new Discord.EmbedBuilder().setTitle(collapseText);
    await lastMessage.edit({ embeds: [collapsedEmbed] });
  }
  return { ok: true, text: 'Image collapsed' };
};

export const commands = [{
  command: new SlashCommandBuilder()
    .setName('imageme')
    .setDescription('Random image search')
    .addStringOption(option =>
      option.setName('text')
        .setDescription('The image search text')
        .setRequired(true)
    )
    .addBooleanOption(option =>
      option.setName('spoiler')
        .setDescription('Add spoiler tags to image?')
        .setRequired(false)
    ),
  execute: async (interaction) => {
    console.log('Received imageme interaction');
    const text = interaction.options.getString('text');
    const spoiler = interaction.options.getBoolean('spoiler');
    await replyWithImage(interaction, {
      text,
      spoiler,
    });
  },
}, {
  command: new SlashCommandBuilder()
    .setName('animateme')
    .setDescription('Random image search (animated)')
    .addStringOption(option =>
      option.setName('text')
        .setDescription('The image search text')
        .setRequired(true)
    )
    .addBooleanOption(option =>
      option.setName('spoiler')
        .setDescription('Add spoiler tags to image?')
        .setRequired(false)
    ),
  execute: async (interaction) => {
    console.log('Received animateme interaction');
    const text = interaction.options.getString('text');
    const spoiler = interaction.options.getBoolean('spoiler');
    await replyWithImage(interaction, {
      text,
      spoiler,
      animate: true,
    });
  },
}, {
  command: new SlashCommandBuilder()
    .setName('pugbomb')
    .setDescription('Many pugs'),
  execute: async (interaction) => {
    console.log('Received pug bomb interaction');
    await replyWithImage(interaction, {
      text: 'cute pug',
      num: 5,
    });
  },
}, {
  command: new SlashCommandBuilder()
    .setName('kittybomb')
    .setDescription('Many cats'),
  execute: async (interaction) => {
    console.log('Received kitty bomb interaction');
    await replyWithImage(interaction, {
      text: 'cute kitty',
      num: 5,
    });
  },
}, {
  command: new SlashCommandBuilder()
    .setName('pikabomb')
    .setDescription('Many pika'),
  execute: async (interaction) => {
    console.log('Received pike bomb interaction');
    await replyWithImage(interaction, {
      text: 'pika',
      num: 5,
    });
  },
}, {
  command: new SlashCommandBuilder()
    .setName('collapse')
    .setDescription('Collapse the last image/animate result'),
  execute: async (interaction) => {
    console.log('Received collapse interaction');
    const { text } = await collapse(interaction);
    await interaction.reply({ content: text, flags: MessageFlags.Ephemeral });
  },
}];


export default (client) => {
  client.on(Events.ClientReady, () => {
    const guild = client.guilds.cache.first();
    collapseChannel = guild?.channels.cache.find(c => c.name === COLLAPSE_SHIFT_CHANNEL);
  });

  if (!IMAGE_SEARCH_ENABLED) {
    console.warn('Missing env var for image me: CHURCHYBOT_BRAVE_API_KEY');
    console.warn('"image me" and "animate me" are disabled!');
  } else {
    client.on('messageCreate', async message => {
      if (message.author.bot) {
        return;
      }

      try {
        const channelName = _.toLower(message.channel.name);

        let matches;
        let searchText;
        let numImages = 1;
        let animated = false;
        let spoiler = _.includes(SPOILER_CHANNELS, channelName);

        if (matches = message.content.match(/^(spoiler )?image me (.+)/i)) {
          spoiler = spoiler || Boolean(matches[1]);
          searchText = matches[2];
        } else if (matches = message.content.match(/^(spoiler )?animate me (.+)/i)) {
          spoiler = spoiler || Boolean(matches[1]);
          searchText = matches[2];
          animated = true;
        } else if (matches = message.content.match(/^(pug|pika|kitty) ?bomb$/i)) {
          const searchMap = {
            pug: 'cute pug',
            kitty: 'cute kitty',
          };
          searchText = searchMap[matches[1]] || matches[1];
          numImages = 5;
        } else if (getChurchybotCommand(message) === 'collapse') {
          const { ok, text } = await collapse(message);
          if (!ok) {
            await message.reply(text);
          }
        }

        if (searchText) {
          console.log(
            `imageme: ${channelName}: Searching for "${searchText}", animated: ${animated}, numImages: ${numImages}`,
          );
          await replyWithImage(message, {
            text: searchText,
            num: numImages,
            animate: animated,
            spoiler,
          });
        }
      } catch (err) {
        console.error('imageme: Error!', err.message);
        console.error(err);
      }
    });
  }
}
