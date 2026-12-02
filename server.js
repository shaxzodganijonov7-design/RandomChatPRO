const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: "*" }
});

const PORT = process.env.PORT || 3000;

app.use(express.static("public"));

app.get("/health", (req, res) => {
  res.json({
    status: "online",
    app: "Random Chat PRO"
  });
});

let waitingUsers = [];
const partners = new Map();
const consents = new Map();
const lastMessages = new Map();

function removeWaiting(id) {
  waitingUsers = waitingUsers.filter(x => x !== id);
}

function endChat(id) {
  const partner = partners.get(id);
  if (!partner) return;

  partners.delete(id);
  partners.delete(partner);

  consents.delete(id);
  consents.delete(partner);

  io.to(partner).emit("partner-left");
  return partner;
}

function matchUser(socket) {
  removeWaiting(socket.id);

  if (partners.has(socket.id)) {
    endChat(socket.id);
  }

  while (waitingUsers.length > 0) {
    const partnerId = waitingUsers.shift();

    if (
      partnerId !== socket.id &&
      io.sockets.sockets.has(partnerId) &&
      !partners.has(partnerId)
    ) {
      partners.set(socket.id, partnerId);
      partners.set(partnerId, socket.id);

      socket.emit("matched", { initiator: true });
      io.to(partnerId).emit("matched", { initiator: false });

      return;
    }
  }

  waitingUsers.push(socket.id);
  socket.emit("searching");
}

io.on("connection", socket => {
  console.log("Ulandi:", socket.id);

  socket.on("random-join", () => {
    matchUser(socket);
  });

  socket.on("video-accept", () => {
    const partner = partners.get(socket.id);
    if (!partner) return;

    let accepted = consents.get(socket.id) || new Set();
    accepted.add(socket.id);
    consents.set(socket.id, accepted);

    let partnerAccepted = consents.get(partner) || new Set();

    if (
      accepted.has(socket.id) &&
      partnerAccepted.has(partner)
    ) {
      io.to(socket.id).emit("video-ready");
      io.to(partner).emit("video-ready");
    } else {
      socket.emit("waiting-consent");
    }
  });

  socket.on("video-signal", data => {
    const partner = partners.get(socket.id);
    if (!partner || !data) return;

    const a = consents.get(socket.id);
    const b = consents.get(partner);

    if (!a?.has(socket.id) || !b?.has(partner)) return;

    io.to(partner).emit("video-signal", data);
  });

  socket.on("chat-message", message => {
    const partner = partners.get(socket.id);

    if (!partner || typeof message !== "string") return;

    const clean = message.trim().slice(0, 500);
    if (!clean) return;

    const now = Date.now();
    const previous = lastMessages.get(socket.id) || 0;

    if (now - previous < 700) return;

    lastMessages.set(socket.id, now);

    io.to(partner).emit("chat-message", {
      text: clean,
      time: now
    });
  });

  socket.on("next", () => {
    removeWaiting(socket.id);
    endChat(socket.id);
    matchUser(socket);
  });

  socket.on("leave-chat", () => {
    removeWaiting(socket.id);
    endChat(socket.id);
  });

  socket.on("report", () => {
    const partner = partners.get(socket.id);

    console.log("Shikoyat:", {
      reporter: socket.id,
      reported: partner || "none",
      time: new Date().toISOString()
    });

    removeWaiting(socket.id);
    endChat(socket.id);

    socket.emit("report-received");
  });

  socket.on("block-user", () => {
    removeWaiting(socket.id);
    endChat(socket.id);
    socket.emit("user-blocked");
  });

  socket.on("disconnect", () => {
    removeWaiting(socket.id);
    endChat(socket.id);
    console.log("Uzildi:", socket.id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("Random Chat PRO ishlayapti!");
  console.log("Port:", PORT);
});
