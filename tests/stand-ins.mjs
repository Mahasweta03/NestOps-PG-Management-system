// A local stand-in for the mail server, so tests never contact a real one.
import net from "node:net";

export const standInEnv = {
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "3197",
  SMTP_USER: "nestops@example.test",
  SMTP_PASS: "mail-password",
  APP_URL: "https://nestops.example.test",
};

const listen = (server, port) => new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));

/** Collects the emails the app sends. */
export async function startMail() {
  const messages = [];
  const server = net.createServer(socket => {
    let buffer = "", data = false, to = "";
    socket.on("error", () => {});
    socket.write("220 test\r\n");
    socket.on("data", chunk => {
      buffer += chunk;
      for (;;) {
        const end = buffer.indexOf(data ? "\r\n.\r\n" : "\r\n");
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + (data ? 5 : 2));
        if (data) {
          data = false;
          messages.push({ to, body: line.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))) });
          socket.write("250 ok\r\n");
        } else if (/^EHLO/i.test(line)) socket.write("250-test\r\n250 AUTH PLAIN\r\n");
        else if (/^AUTH/i.test(line)) socket.write("235 ok\r\n");
        else if (/^DATA/i.test(line)) { data = true; socket.write("354 go\r\n"); }
        else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
        else { to = /^RCPT TO:<(.+?)>/i.exec(line)?.[1] ?? to; socket.write("250 ok\r\n"); }
      }
    });
  });
  await listen(server, 3197);
  return {
    messages,
    async waitFor(count, ms = 10_000) {
      for (const end = Date.now() + ms; messages.length < count && Date.now() < end;) await new Promise(r => setTimeout(r, 100));
      return messages[count - 1];
    },
    close: () => server.close(),
  };
}

export const inviteToken = message => /\/accept-invite#([0-9a-f]{64})/.exec(message.body)?.[1];
export const resetToken = message => /\/reset-password#([0-9a-f]{64})/.exec(message.body)?.[1];
