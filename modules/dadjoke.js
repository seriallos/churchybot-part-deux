import { SlashCommandBuilder } from 'discord.js';
import got from 'got';

export const command = new SlashCommandBuilder()
  .setName('dadjoke')
  .setDescription('A dad joke is a short joke, typically a pun, presented as a one-liner or a question and answer.');

const url = 'https://icanhazdadjoke.com/';

export const execute = async responder => {
  console.log('dadjoke requested');
  let joke;
  try {
    const results = await got(url, { headers: { Accept: 'application/json' }, timeout: { request: 10000 } }).json();
    joke = results.joke;
  } catch (error) {
    console.error('dadjoke: unable to fetch a joke:', error.message);
  }

  await responder.reply(joke || 'The dad joke service is not responding. That is the joke.');
};

export default (client) => {
  client.on('messageCreate', async message => {
    // ignore bot messages
    if (message.author.bot) {
      return;
    }
    if (message.content.match(/^dad ?joke$/)) {
      await execute(message);
    }
  });
}
