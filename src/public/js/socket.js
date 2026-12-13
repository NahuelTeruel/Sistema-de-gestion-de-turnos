// Cliente Socket.IO compartido por las vistas en vivo.
(() => {
  if (typeof io === "undefined") {
    console.error("Socket.IO no está disponible en el cliente.");
    return;
  }

  const socket = io();

  // Evita que un nombre, descripción o email con HTML se interprete como código.
  const esc = (valor) =>
    String(valor ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[c]);

  // ---------------------------------------------------------------------------
  // Paginación del panel en vivo
  // ---------------------------------------------------------------------------
  // El tamaño de página se toma de data-page-size en cada contenedor, así la
  // vista decide cuántos ítems mostrar sin tocar este archivo.
  const readPageSize = (container, fallback) => {
    const value = Number.parseInt(container?.dataset.pageSize ?? "", 10);
    return Number.isInteger(value) && value > 0 ? value : fallback;
  };

  const paginationHtml = (page, totalPages, totalItems, label) => `
    <nav class="pagination" aria-label="Paginación de ${label} en vivo">
      <button type="button" class="pagination__link" data-page="prev"${
        page === 1 ? " disabled" : ""
      }>← Anterior</button>

      <span class="pagination__info">
        Página <strong>${page}</strong> de <strong>${totalPages}</strong>
        · ${totalItems} ${label}
      </span>

      <button type="button" class="pagination__link" data-page="next"${
        page === totalPages ? " disabled" : ""
      }>Siguiente →</button>
    </nav>`;

  // Fábrica de paneles paginados: guarda los ítems recibidos por Socket.IO,
  // recorta la página actual y vuelve a dibujar los controles al cambiar.
  const createLivePanel = ({
    containerId,
    fallbackPageSize,
    renderItems,
    emptyText,
    label,
    wrapperClass,
  }) => {
    let items = [];
    let page = 1;

    const render = () => {
      const container = document.getElementById(containerId);

      if (!container) return;

      if (items.length === 0) {
        container.innerHTML = `<p class="empty-state">${emptyText}</p>`;
        return;
      }

      const pageSize = readPageSize(container, fallbackPageSize);
      const totalPages = Math.ceil(items.length / pageSize);

      // Si una actualización reduce la cantidad de páginas, se ajusta a la última.
      if (page > totalPages) page = totalPages;
      if (page < 1) page = 1;

      const start = (page - 1) * pageSize;
      const pageItems = items.slice(start, start + pageSize);

      // Los controles siempre están visibles; solo se deshabilitan en los extremos.
      container.innerHTML =
        `<div class="${wrapperClass}">${pageItems.map(renderItems).join("")}</div>` +
        paginationHtml(page, totalPages, items.length, label);

      container
        .querySelector('[data-page="prev"]')
        ?.addEventListener("click", () => {
          if (page > 1) {
            page -= 1;
            render();
          }
        });

      container
        .querySelector('[data-page="next"]')
        ?.addEventListener("click", () => {
          if (page < totalPages) {
            page += 1;
            render();
          }
        });
    };

    return (data) => {
      items = Array.isArray(data) ? data : [];
      render();
    };
  };

  // ---------------------------------------------------------------------------
  // Servicios
  // ---------------------------------------------------------------------------
  const serviceCardHtml = (s) => `
    <article class="service-card ${s.available ? "" : "is-unavailable"}">
      <div class="service-card__top">
        <span class="service-category">${esc(s.category)}</span>
        ${
          s.available
            ? '<span class="badge badge--ok">Disponible</span>'
            : '<span class="badge badge--off">No disponible</span>'
        }
      </div>
      <h3>${esc(s.name)}</h3>
      <p class="service-description">${esc(s.description)}</p>
      <dl class="service-meta">
        <div>
          <dt>Precio</dt>
          <dd class="service-price">$${esc(s.price)}</dd>
        </div>
        <div>
          <dt>Duración</dt>
          <dd>${esc(s.duration)} min</dd>
        </div>
      </dl>
    </article>`;

  const renderServices = createLivePanel({
    containerId: "services-live",
    fallbackPageSize: 6,
    renderItems: serviceCardHtml,
    emptyText: "No hay servicios.",
    label: "servicios",
    wrapperClass: "services",
  });

  socket.on("services_updated", renderServices);

  // ---------------------------------------------------------------------------
  // Reservas
  // ---------------------------------------------------------------------------
  const statusClass = (status) => {
    const value = String(status ?? "").toLowerCase();
    if (value === "confirmada") return "is-confirmed";
    if (value === "cancelada") return "is-cancelled";
    return "is-pending";
  };

  const statusBadge = (status) => {
    const value = String(status ?? "").toLowerCase();
    if (value === "confirmada") {
      return '<span class="badge badge--ok">Confirmada</span>';
    }
    if (value === "cancelada") {
      return '<span class="badge badge--off">Cancelada</span>';
    }
    return `<span class="badge badge--pending">${esc(
      String(status ?? "").charAt(0).toUpperCase() + String(status ?? "").slice(1)
    )}</span>`;
  };

  const servicesHtml = (services) => {
    if (!services || services.length === 0) {
      return '<p class="booking-empty">Sin servicios asignados.</p>';
    }

    const items = services.map((item) => `
      <li>
        <span>${item.service ? esc(item.service.name) : "Servicio eliminado"}</span>
        <span class="booking-qty">×${esc(item.quantity)}</span>
      </li>`).join("");

    return `<ul class="booking-services">${items}</ul>`;
  };

  const bookingCardHtml = (b) => `
    <article class="booking-card ${statusClass(b.status)}">
      <div class="booking-card__top">
        <span class="booking-date">${esc(b.date)}</span>
        ${statusBadge(b.status)}
      </div>
      <h3>${esc(b.clientName)}</h3>
      <p class="booking-email">${esc(b.clientEmail)}</p>
      <dl class="booking-meta">
        <div>
          <dt>Hora</dt>
          <dd>${esc(b.time)}</dd>
        </div>
        <div>
          <dt>Servicios</dt>
          <dd>${esc((b.services || []).length)}</dd>
        </div>
      </dl>
      ${servicesHtml(b.services)}
    </article>`;

  const renderBookings = createLivePanel({
    containerId: "bookings-live",
    fallbackPageSize: 6,
    renderItems: bookingCardHtml,
    emptyText: "No hay reservas.",
    label: "reservas",
    wrapperClass: "bookings",
  });

  socket.on("bookings_updated", renderBookings);
})();
