
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3000;

let waitingUsers = [];
const activeChats = new Map();
const lastMessages = new Map();

app.use(express.static("public"));

app.get("/health", (req, res) => {
  res.json({
    status: "online",
    app: "Random Chat PRO"
  });
});

function removeFromWaiting(id) {
  waitingUsers = waitingUsers.filter(user => user !== id);
}

function endChat(id, notify = true) {
  const partner = activeChats.get(id);

  if (!partner) return;

  activeChats.delete(id);
  activeChats.delete(partner);

  lastMessages.delete(id);
  lastMessages.delete(partner);

  if (notify && io.sockets.sockets.has(partner)) {
    io.to(partner).emit("partner-left");
  }
}

function findPartner(socket) {
  removeFromWaiting(socket.id);

  if (activeChats.has(socket.id)) {
    endChat(socket.id);
  }

  while (waitingUsers.length > 0) {
    const partnerId = waitingUsers.shift();

    if (
      partnerId !== socket.id &&
      io.sockets.sockets.has(partnerId) &&
      !activeChats.has(partnerId)
    ) {
      activeChats.set(socket.id, partnerId);
      activeChats.set(partnerId, socket.id);

      socket.emit("matched");
      io.to(partnerId).emit("matched");

      return;
    }
  }

  waitingUsers.push(socket.id);
  socket.emit("searching");
}

io.on("connection", socket => {
  console.log("Ulandi:", socket.id);

  socket.on("random-join", () => {
    findPartner(socket);
  });

  socket.on("next", () => {
    removeFromWaiting(socket.id);
    endChat(socket.id);
    findPartner(socket);
  });

  socket.on("chat-message", message => {
    const partner = activeChats.get(socket.id);

    if (!partner || typeof message !== "string") return;

    const clean = message.trim().slice(0, 500);

    if (!clean) return;

    const now = Date.now();
    const previous = lastMessages.get(socket.id) || 0;

    if (now - previous < 700) {
      socket.emit("message-error", "Juda tez yozdingiz.");
      return;
    }

    lastMessages.set(socket.id, now);

    io.to(partner).emit("chat-message", {
      text: clean,
      time: now
    });
  });

  socket.on("report", () => {
    const partner = activeChats.get(socket.id);

    console.log("Shikoyat yuborildi:", socket.id);

    if (partner) {
      socket.emit("report-received");
      endChat(socket.id);
    }
  });

  socket.on("leave-chat", () => {
    removeFromWaiting(socket.id);
    endChat(socket.id);
  });

  socket.on("disconnect", () => {
    removeFromWaiting(socket.id);
    endChat(socket.id);
    console.log("Uzildi:", socket.id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("Random Chat PRO server ishlayapti!");
  console.log("Port:", PORT);
});
