import mongoose from 'mongoose';
import { isMergedCustomerCollection } from '../identity/mergedCustomers.js';
import { isBackfilled } from './platformOrders.service.js';

/**
 * One "My Orders" for the customer, across every service.
 *
 * The app's Orders screen showed Food only; Quick kept its own list, rides
 * their own history and Services its own bookings, so a customer who ordered
 * groceries and took a cab looked in three places. This reads all of them for
 * the signed-in customer and returns one newest-first list in one shape, each
 * row carrying the app route of that service's own detail screen -- the detail
 * screens stay each service's.
 *
 * The customer is the platform account (`users`, the id in the token). Food
 * and Taxi key their records by it already; Quick, Services and the Shop keep
 * their own customer rows, found by platformUserId, else the same phone.
 *
 * Read-only.
 */

const SERVICE_LABEL = {
  food: 'Food',
  quick: 'Quick',
  medical: 'Medical',
  taxi: 'Rides',
  parcel: 'Parcel',
  rental: 'Rental',
  services: 'Services',
  shop: 'Shop',
};

const coll = (name) => mongoose.connection.collection(name);
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ''));
const lastTen = (phone) => String(phone || '').replace(/\D/g, '').slice(-10);
// Services statuses in the customer's words (the booking screen's own).
const SERVICE_STATUS_LABEL = { no_vendors: 'No professional available', searching: 'Finding a professional' };

const humanize = (s) => String(s || '').replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/* ---------------------------------------------------------------- states */

// Checkouts the customer abandoned before paying are not orders they placed.
const HIDDEN_STORE_STATUSES = new Set(['pending_payment', 'payment_failed']);

function storeState(status) {
  if (status === 'delivered') return 'completed';
  if (String(status).startsWith('cancelled') || status === 'rejected' || status === 'refunded') return 'cancelled';
  return 'ongoing';
}
function rideState(status) {
  if (status === 'completed') return 'completed';
  if (String(status).startsWith('cancel') || status === 'expired' || status === 'no_driver_found') return 'cancelled';
  return 'ongoing';
}
function bookingState(status) {
  if (status === 'completed') return 'completed';
  if (['cancelled', 'rejected', 'expired', 'refunded'].includes(status)) return 'cancelled';
  return 'ongoing';
}

const STORE_LABEL = {
  created: 'Placed',
  confirmed: 'Accepted',
  preparing: 'Being prepared',
  ready_for_pickup: 'Ready for pickup',
  picked_up: 'On the way',
  reached_drop: 'Arriving',
  delivered: 'Delivered',
};
const storeLabel = (s) => STORE_LABEL[s] || (String(s).startsWith('cancelled') ? 'Cancelled' : humanize(s));

/* ------------------------------------------------------------- identity */

/**
 * The customer's own ids in the services that keep their own customer rows.
 * Also used by the help centre (core/support/customerSupport.service.js).
 */
export async function linkedIds(collection, platformId, phone) {
  const or = [{ platformUserId: oid(platformId) }];
  const ten = lastTen(phone);
  if (ten.length === 10) or.push({ phone: { $in: [ten, `+91${ten}`, `91${ten}`, `+91 ${ten}`] } });
  const rows = await coll(collection).find({ $or: or }).project({ _id: 1 }).toArray();
  const ids = rows.map((r) => r._id);
  // Quick keys its rows by the platform id since the qc_users merge; a row
  // not merged yet still names its qc_users id, so both are asked for.
  if (isMergedCustomerCollection(collection) && isId(platformId)) ids.unshift(oid(platformId));
  return ids;
}

/* -------------------------------------------------------------- sources */

const itemsSummary = (items = []) => {
  const real = items.filter((i) => !i?.isFreebie);
  if (!real.length) return '';
  const first = `${real[0].quantity || 1} × ${real[0].name || 'Item'}`;
  return real.length > 1 ? `${first}, +${real.length - 1} more` : first;
};

async function sellerNames(collection, ids, nameField = 'restaurantName') {
  const list = [...new Set(ids.map(String).filter(isId))];
  if (!list.length) return new Map();
  const rows = await coll(collection).find({ _id: { $in: list.map(oid) } }).project({ [nameField]: 1, storeType: 1 }).toArray();
  return new Map(rows.map((r) => [String(r._id), { ...r, restaurantName: r[nameField] }]));
}

// The Shop names its seller field sellerId and the seller's name sellerName.
async function storeOrders({ collection, sellers, userIds, before, limit, key, route, sellerField = 'restaurantId', nameField }) {
  if (!userIds.length) return [];
  const docs = await coll(collection)
    .find({ userId: { $in: userIds }, createdAt: { $lt: before }, orderStatus: { $nin: [...HIDDEN_STORE_STATUSES] } })
    .sort({ createdAt: -1 })
    .limit(limit)
    .project({ orderStatus: 1, order_id: 1, orderId: 1, [sellerField]: 1, items: 1, pricing: 1, createdAt: 1 })
    .toArray();
  const names = await sellerNames(sellers, docs.map((d) => d[sellerField]), nameField);
  return docs.map((d) => {
    const seller = names.get(String(d[sellerField]));
    const service = key === 'quick' && String(seller?.storeType || '').toLowerCase() === 'pharmacy' ? 'medical' : key;
    return {
      key: `${key}:${d._id}`,
      id: String(d._id),
      service,
      serviceLabel: SERVICE_LABEL[service],
      number: d.order_id || (typeof d.orderId === 'string' ? d.orderId : '') || String(d._id).slice(-6).toUpperCase(),
      title: seller?.restaurantName || 'Order',
      subtitle: itemsSummary(d.items),
      amount: Number(d.pricing?.total) || 0,
      state: storeState(d.orderStatus),
      statusLabel: storeLabel(d.orderStatus),
      createdAt: d.createdAt,
      route: route(String(d._id)),
    };
  });
}

const TAXI_SERVICE = (d) => {
  const t = String(d.serviceType || '').toLowerCase();
  // serviceType says it; every ride carries an (empty) parcel block by default.
  if (t.includes('parcel') || t === 'delivery' || d.parcel?.category) return 'parcel';
  if (t.includes('rental')) return 'rental';
  return 'taxi';
};

async function rides({ userId, before, limit }) {
  const docs = await coll('taxirides')
    .find({ userId: oid(userId), createdAt: { $lt: before } })
    .sort({ createdAt: -1 })
    .limit(limit)
    .project({ status: 1, serviceType: 1, parcel: 1, pickupAddress: 1, dropAddress: 1, fare: 1, createdAt: 1, completedAt: 1 })
    .toArray();
  return docs.map((d) => {
    const service = TAXI_SERVICE(d);
    const to = String(d.dropAddress || '').split(',')[0].trim();
    return {
      key: `taxi:${d._id}`,
      id: String(d._id),
      service,
      serviceLabel: SERVICE_LABEL[service],
      number: String(d._id).slice(-6).toUpperCase(),
      title: to ? `${service === 'parcel' ? 'Parcel' : 'Ride'} to ${to}` : SERVICE_LABEL[service],
      subtitle: [d.pickupAddress, d.dropAddress].filter(Boolean).map((a) => String(a).split(',')[0].trim()).join(' → '),
      amount: Number(d.fare) || 0,
      state: rideState(d.status),
      statusLabel: d.status === 'completed' ? 'Completed' : String(d.status).startsWith('cancel') ? 'Cancelled' : humanize(d.status),
      createdAt: d.createdAt,
      // The taxi app's own ride screen; it loads the ride by id, parcels included.
      route: `/taxi/user/ride/detail/${d._id}`,
    };
  });
}

async function bookings({ userIds, before, limit }) {
  if (!userIds.length) return [];
  const docs = await coll('sp_bookings')
    .find({ userId: { $in: userIds }, createdAt: { $lt: before } })
    .sort({ createdAt: -1 })
    .limit(limit)
    .project({ status: 1, bookingNumber: 1, serviceName: 1, serviceCategory: 1, finalAmount: 1, userPayableAmount: 1, scheduledDate: 1, timeSlot: 1, createdAt: 1 })
    .toArray();
  return docs.map((d) => ({
    key: `services:${d._id}`,
    id: String(d._id),
    service: 'services',
    serviceLabel: SERVICE_LABEL.services,
    number: d.bookingNumber || String(d._id).slice(-6).toUpperCase(),
    title: d.serviceName || d.serviceCategory || 'Booking',
    subtitle: d.scheduledDate
      ? `For ${new Date(d.scheduledDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}${d.timeSlot?.start ? `, ${d.timeSlot.start}` : ''}`
      : '',
    amount: Number(d.userPayableAmount ?? d.finalAmount) || 0,
    state: bookingState(d.status),
    statusLabel: SERVICE_STATUS_LABEL[d.status] || humanize(d.status),
    createdAt: d.createdAt,
    route: `/services/bookings/${d._id}`,
  }));
}

/* ------------------------------------------------------------------ list */

const SERVICE_FILTERS = ['food', 'quick', 'medical', 'taxi', 'parcel', 'rental', 'services', 'shop'];

// Filters the customer thinks of as one app. Rides, parcels and rentals are
// all booked in the taxi app; medicines are ordered in the quick app. The
// single-service filters above still pick out one kind.
const SERVICE_GROUPS = {
  rides: ['taxi', 'parcel', 'rental'],
  quick_all: ['quick', 'medical'],
};

/**
 * @param {string} userId  the signed-in customer's platform id
 * @param {object} query   { service?, state?: 'ongoing'|'past', before?: ISO date, limit? }
 * @returns {{ items, nextBefore, ongoingCount }}
 */
/* ------------------------------------------------- the common record */

// platform_orders (core/orders/platformOrder.model.js) -> this list's shape.
const COMMON_KEY = { food: 'food', quickCommerce: 'quick', ecommerce: 'shop', taxi: 'taxi', serviceProvider: 'services' };
const commonService = (r) => {
  if (r.service === 'quickCommerce') return r.kind === 'medical' ? 'medical' : 'quick';
  if (r.service === 'taxi') return r.kind === 'parcel' || r.kind === 'rental' ? r.kind : 'taxi';
  return COMMON_KEY[r.service];
};
const commonState = (status) => (['delivered', 'completed'].includes(status) ? 'completed' : ['cancelled', 'refunded'].includes(status) ? 'cancelled' : 'ongoing');
function commonLabel(r) {
  if (r.status === 'refunded') return 'Refunded';
  if (r.service === 'taxi') return r.rawStatus === 'completed' ? 'Completed' : String(r.rawStatus).startsWith('cancel') ? 'Cancelled' : humanize(r.rawStatus);
  if (r.service === 'serviceProvider') return SERVICE_STATUS_LABEL[r.rawStatus] || humanize(r.rawStatus);
  return storeLabel(r.rawStatus);
}

async function commonOrders({ userId, before, limit, kinds, state }) {
  const filter = { platformUserId: oid(userId), visible: true, createdAt: { $lt: before } };
  const KIND = {
    food: { service: 'food' },
    quick: { service: 'quickCommerce', kind: { $ne: 'medical' } },
    medical: { service: 'quickCommerce', kind: 'medical' },
    shop: { service: 'ecommerce' },
    taxi: { service: 'taxi', kind: { $nin: ['parcel', 'rental'] } },
    parcel: { service: 'taxi', kind: 'parcel' },
    rental: { service: 'taxi', kind: 'rental' },
    services: { service: 'serviceProvider' },
  };
  const byKind = kinds.length ? { $or: kinds.map((k) => KIND[k]).filter(Boolean) } : {};
  Object.assign(filter, byKind);
  if (state === 'ongoing') filter.status = { $nin: ['delivered', 'completed', 'cancelled', 'refunded'] };
  if (state === 'past') filter.status = { $in: ['delivered', 'completed', 'cancelled', 'refunded'] };
  const docs = await coll('platform_orders').find(filter).sort({ createdAt: -1 }).limit(limit + 1).toArray();
  const rows = docs.map((r) => {
    const service = commonService(r);
    return {
      key: `${COMMON_KEY[r.service]}:${r.sourceId}`,
      id: String(r.sourceId),
      service,
      serviceLabel: SERVICE_LABEL[service],
      number: r.number || String(r.sourceId).slice(-6).toUpperCase(),
      title: r.title,
      subtitle: r.summary,
      amount: Number(r.amounts?.total) || 0,
      state: commonState(r.status),
      statusLabel: commonLabel(r),
      createdAt: r.createdAt,
      route: r.route,
    };
  });
  const items = rows.slice(0, limit);
  let ongoingCount;
  if (state !== 'past') {
    ongoingCount = await coll('platform_orders').countDocuments({
      platformUserId: oid(userId), visible: true, ...byKind,
      status: { $nin: ['delivered', 'completed', 'cancelled', 'refunded'] },
    });
  }
  return {
    items,
    nextBefore: rows.length > limit && items.length ? new Date(items[items.length - 1].createdAt).toISOString() : null,
    ongoingCount,
  };
}

export async function listMyOrders(userId, query = {}) {
  if (!isId(userId)) return { items: [], nextBefore: null, ongoingCount: 0 };
  // Once platform_orders is backfilled (scripts/migrations/backfillPlatformOrders.mjs)
  // it is the one place to read; until then each service is read as before.
  if (await isBackfilled().catch(() => false)) {
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
    const before = query.before && !Number.isNaN(Date.parse(query.before)) ? new Date(query.before) : new Date(Date.now() + 60_000);
    const service = SERVICE_FILTERS.includes(query.service) || SERVICE_GROUPS[query.service] ? query.service : '';
    const kinds = SERVICE_GROUPS[service] || (service ? [service] : []);
    const state = query.state === 'ongoing' || query.state === 'past' ? query.state : '';
    return commonOrders({ userId, before, limit, kinds, state });
  }
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const before = query.before && !Number.isNaN(Date.parse(query.before)) ? new Date(query.before) : new Date(Date.now() + 60_000);
  const service = SERVICE_FILTERS.includes(query.service) || SERVICE_GROUPS[query.service] ? query.service : '';
  const kinds = SERVICE_GROUPS[service] || (service ? [service] : []);
  const state = query.state === 'ongoing' || query.state === 'past' ? query.state : '';

  const me = await coll('users').findOne({ _id: oid(userId) }, { projection: { phone: 1 } });
  const [qcIds, spIds, shopIds] = await Promise.all([
    linkedIds('qc_users', userId, me?.phone),
    linkedIds('sp_users', userId, me?.phone),
    linkedIds('ecom_users', userId, me?.phone),
  ]);

  // Each source is read one page deep; after merging, the page is exact.
  const want = (keys) => !kinds.length || keys.some((k) => kinds.includes(k));
  const lists = await Promise.all([
    want(['food']) ? storeOrders({ collection: 'food_orders', sellers: 'food_restaurants', userIds: [oid(userId)], before, limit, key: 'food', route: (id) => `/food/user/orders/${id}` }) : [],
    want(['quick', 'medical']) ? storeOrders({ collection: 'qc_orders', sellers: 'qc_restaurants', userIds: qcIds, before, limit, key: 'quick', route: (id) => `/quick/orders/${id}` }) : [],
    want(['taxi', 'parcel', 'rental']) ? rides({ userId, before, limit }) : [],
    want(['services']) ? bookings({ userIds: spIds, before, limit }) : [],
    want(['shop']) ? storeOrders({ collection: 'ecom_orders', sellers: 'ecom_sellers', userIds: shopIds, before, limit, key: 'shop', route: (id) => `/shop/orders/${id}`, sellerField: 'sellerId', nameField: 'sellerName' }) : [],
  ]);

  let rows = lists.flat();
  if (kinds.length) rows = rows.filter((r) => kinds.includes(r.service));
  if (state === 'ongoing') rows = rows.filter((r) => r.state === 'ongoing');
  if (state === 'past') rows = rows.filter((r) => r.state !== 'ongoing');
  rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const items = rows.slice(0, limit);
  const full = rows.length > limit || lists.some((l) => l.length === limit);
  return {
    items,
    nextBefore: full && items.length ? new Date(items[items.length - 1].createdAt).toISOString() : null,
    ongoingCount: state === 'past' ? undefined : rows.filter((r) => r.state === 'ongoing').length,
  };
}
