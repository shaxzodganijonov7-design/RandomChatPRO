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

function removeWaiting(id) {
  waitingUsers = waitingUsers.filter(user => user !== id);
}

function endChat(id, eventName = "partner-left") {
  const partner = partners.get(id);

  if (!partner) return;

  partners.delete(id);
  partners.delete(partner);

  io.to(partner).emit(eventName);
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

      socket.emit("matched", {
        initiator: true
      });

      io.to(partnerId).emit("matched", {
        initiator: false
      });

      console.log("Juftlik yaratildi:", socket.id, partnerId);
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

  socket.on("video-signal", data => {
    const partner = partners.get(socket.id);

    if (!partner || !data) return;

    io.to(partner).emit("video-signal", data);
  });

  socket.on("next", () => {
    removeWaiting(socket.id);

    // Suhbatdosh ham yangi odam qidirishga qaytadi.
    endChat(socket.id, "partner-next");

    matchUser(socket);
  });

  socket.on("leave-chat", () => {
    removeWaiting(socket.id);
    endChat(socket.id, "partner-left");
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

  socket.on("disconnect", () => {
    removeWaiting(socket.id);
    endChat(socket.id);

    console.log("Uzildi:", socket.id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("Random Chat PRO server ishlayapti!");
  console.log("Port:", PORT);
});
