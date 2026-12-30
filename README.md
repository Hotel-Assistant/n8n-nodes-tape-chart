# n8n-nodes-tape-chart

[n8n](https://n8n.io) nodes for the Tape Chart hotel PMS. Your workflows can react to what happens in the hotel and work with reservations, rooms, guests and folios.

- **Tape Chart Trigger** starts a workflow when a reservation is made, changed or cancelled, when a guest checks in or out, when money is recorded, when a room is blocked.
- **Tape Chart** reads and changes things in the PMS. It can also be a tool of an AI agent.

> Version 0.1.0, not on npm yet. Tested with n8n 3.7.6.

[Install](#install) · [Connect](#connect-to-your-pms) · [Trigger](#tape-chart-trigger) · [Operations](#operations) · [Ticks](#what-to-tick-in-the-pms) · [No duplicates](#nothing-twice) · [Examples](#examples) · [Development](#development)

## Install

When the package is on npm, follow the [n8n guide for community nodes](https://docs.n8n.io/integrations/community-nodes/installation-and-management) and enter `n8n-nodes-tape-chart`. Until n8n has verified the package, a self-hosted n8n 3 also needs `N8N_UNVERIFIED_PACKAGES_ENABLED=true`, and n8n Cloud cannot install it.

To try it now, see [Development](#development).

## Connect to your PMS

1. In the PMS, make a connection for n8n and copy its code. The code is shown once. On a PMS without connections for n8n, a personal API key works the same way.
2. In n8n, add the credential **Tape Chart API**:
   - **PMS Address**: the address you open the PMS on, for example `https://pms.example.com`
   - **Connection Code**: the code, it starts with `pmsk_`

What a workflow may do is decided in the PMS, by what you allowed the connection. If something is not allowed, the node says so and nothing is changed.

The code is sent only to the address in the credential, only over `https` (plain `http` works for `localhost` alone), and never along a redirect.

**Using AI agents?** Make a separate connection with only the rights the agent needs. As a tool, the node gives the model everything the connection may do. For payments, cancellations and changes put a [person in between](https://docs.n8n.io/build/integrate-ai/ai-examples/human-in-the-loop-for-tools).

## Tape Chart Trigger

Choose the events and publish the workflow. The node tells the PMS where to send them, and takes that back when you unpublish.

| Field | |
|---|---|
| Property | Leave empty when the connection reaches one hotel |
| Events | Reservation created, updated, cancelled, no-show, checked in, checked out; payment recorded; block created, archived |
| Skip Changes Made by This Connection | On. Stops a workflow from starting itself. **Needs a newer PMS**: on an older one publishing fails with a message, and you decide whether to turn it off |
| Fetch Full Reservation | Off. The event carries only IDs and states. Turned on, guest names stay in the execution history of n8n |

One event looks like this:

```json
{
  "id": "44444444-4444-4444-8444-444444444444",
  "type": "reservation.cancelled",
  "occurredAt": "2030-05-10T08:00:00+00:00",
  "propertyId": "11111111-1111-4111-8111-111111111111",
  "data": { "reservationId": "22222222-2222-4222-8222-222222222222", "number": "123456789", "status": "cancelled", "stayState": "cancelled",
    "actor": { "kind": "person" }, "changed": ["status"], "previousStatus": "confirmed" },
  "deliveryId": "33333333-3333-4333-8333-333333333333",
  "attempt": 1
}
```

`actor`, `changed` and `previousStatus` come from a newer PMS:

- `actor.kind` is `person` (somebody on the screen), `connection` (with its `connectionId`) or `system` (a scheduled job, online booking, a payment provider).
- `changed` says what changed: `status`, `stay`, `unit`, `occupancy`, `guest`, `ratePlan`, `price`, `externalReference`, `times`, `services`, and `archived` for a block. It is empty for something new. More words may come later.
- `previousStatus` is the status of the reservation before the change, empty (`null`) for a new reservation, a payment and a block.

Good to know:

- **n8n must have a public `https` address on port 443.** The PMS does not send to `localhost`, to IP addresses or into a private network. Without a public address use a Schedule Trigger with *Reservation > Get Many*, as in example 7.
- **Events leave right after the change**, or up to a minute later when that did not work. An older PMS always sends once a minute. While you listen for a test event in the editor, make the change in the PMS and wait.
- **An event can arrive twice**, and two events can arrive in the wrong order. Creating, paying, notifying and sending with this node stay single, see [Nothing twice](#nothing-twice). Before a node of another service that must not repeat, put *Remove Duplicates* on `{{ $json.id }}` with *Retry On Fail* on: when the first two events come at the same moment, n8n's own node fails for one of them. Read the reservation instead of trusting the event to be the latest.
- **Events can be lost.** After eight failed attempts the PMS gives up on one. Example 7 finds what was missed.
- **Skipping own changes has a price.** Two workflows on one connection do not hear each other, and two different connections can still go round in circles; to stop that, filter on `{{ $json.data.actor.kind }}`. What a person does on the PMS screen always arrives.
- **Set the time zone of the workflow to the one of the hotel** (*Workflow > Settings*). Schedules and `$now` follow it.
- Every delivery is checked by its signature ([Standard Webhooks](https://www.standardwebhooks.com)). A wrong one is answered with 401 and starts nothing. The test event sent from the PMS screen is answered and starts nothing.
- Before you change the credential to one of another person or connection, unpublish the workflow. The new one cannot see the old subscription, and events would come twice.

## Operations

| Resource | Operations |
|---|---|
| Reservation | Get Many, Get, Get by Number, Get Guests, Get History, Create, Create Many, Update, Add Service, Remove Service, Check In, Check Out, Cancel, No-Show, Append Note\* |
| Quote | Price, Booking |
| Reservation Change | Request, Get, Apply, Discard |
| Folio | Get, Record Payment |
| Availability | Get |
| Block | Get Many, Get, Create, Archive |
| Guest | Get Many, Get, Create, Update, Record Event |
| Property | Get Many, Get Room Types, Get Rooms, Get Services, Get Setup |
| Message | Send Template\* |
| Staff | Notify\* |

\* **Needs a newer PMS version.** On an older one these three answer "not found":

| Operation | What it does | Limits |
|---|---|---|
| Reservation > Append Note | Adds a line under the staff notes, never replaces them | 1000 characters, 4000 in all notes of a reservation |
| Message > Send Template | Queues one of the hotel's own templates to the guest, outside the quiet hours. The answer says `queued`, not delivered | No marketing templates, no free text. The same template once a day per reservation, 200 messages a day |
| Staff > Notify | Shows a notification in the PMS to a role, a person or everyone | Title 80 characters, text 300, no web addresses. 60 an hour |

The PMS does not send a message to an email or phone that a connection changed, until a person corrects it or writes to the guest from the PMS.

Rates, email design and guest duplicates are not in the node yet. For those use the HTTP Request node with the same credential (*Predefined Credential Type > Tape Chart API*).

**Dates.** Check-out and "to" are the day *after* the last night. Dates are the days of the hotel; no time zone is applied to them.

**Price first, then book or change.** *Quote > Booking* fixes a price for 15 minutes; pass its ID to *Reservation > Create*. *Reservation Change > Request* shows what a change costs; *Apply* makes it. They are two steps on purpose, so you can put a condition or a person between them. If you do not need to choose, *Update*, *Cancel* and *No-Show* do it in one.

**Errors** say what the PMS refused, the reason in one word (for example `overbooking`), and a request ID to quote to whoever looks after the PMS. With *On Error > Continue* the same comes as data: `error`, `slug`, `reason`, `status`, `requestId`. When the PMS says there are too many requests, the node waits as long as it is told, up to a minute, and tries again.

## What to tick in the PMS

A connection may do only what is ticked for it. A new hotel connection starts with everything under *Starts on*; tick the rest yourself.

| Tick in the PMS | Starts | Operations that need it |
|---|---|---|
| Bookings and calendar | on | Reservation: Get Many, Get, Get by Number, Get Guests\*\*, Get History · Reservation Change: Get · Folio: Get · Availability · Block: Get Many, Get · Property: Get Services · trigger: reservation and block events |
| Rooms | on | Property: Get Room Types, Get Rooms (Bookings and calendar is enough too) |
| Prices | on | Quote: Price · the Rate Plan list |
| Bills and payments | on | the money in Folio: Get, *Only With Debt*, trigger: Payment Recorded |
| Guests, with contacts hidden | on | Guest: Get Many, Get · guest names in reservations |
| Message templates | on | the Template list of Send Template |
| Hears at once when something happens | on | Tape Chart Trigger, every event |
| Notifies the staff | on | Staff: Notify\* |
| Adds a note to a booking | on | Reservation: Append Note\* |
| **Messages a guest from a template** | **off** | Message: Send Template\* |
| Makes new bookings | off | Reservation: Create, Create Many · Quote: Booking |
| Changes bookings and adds services | off | Reservation: Update, Add Service, Remove Service · Reservation Change: Request, Apply, Discard |
| Checks guests in and out | off | Reservation: Check In, Check Out · Reservation Change: Early Departure (with the tick above) |
| Cancels and marks no-shows | off | Reservation: Cancel, No-Show · Reservation Change to cancel, no-show or reinstate |
| Closes rooms | off | Block: Create, Archive |
| Records payments | off | Folio: Record Payment |
| Creates and edits guests | off | Guest: Create, Update |
| Records events about a guest | off | Guest: Record Event |

\*\* Get Guests also needs *Guests, with contacts hidden*. A manual price, a past stay and an own penalty amount have rights of their own. The labels may differ a little between PMS versions.

## Nothing twice

A workflow can run twice for one event: n8n retries, the PMS sends again, you press *Retry*. So changes carry an **Idempotency Key**, and the PMS does the same key only once in 24 hours.

- After a Tape Chart Trigger the node makes the key itself: `<event ID>-<node ID>-<item number>`. In the later passes of a loop `-r1`, `-r2` and so on is added.
- In any other workflow you must fill it in for *Record Payment*, every *Create*, *Send Template*, *Append Note* and *Notify*. Use what is the same when the same work is repeated, such as an order number: `={{ "order-" + $json.orderId }}`. Several items need several keys. For scheduled notifications `={{ "arrivals-" + $execution.id }}` is enough, as in the examples.
- Elsewhere the node falls back to the number of the execution, which covers *Retry On Fail*.

If an error says it is not known whether the change was made, repeat it with the same key.

## Examples

Import a file from [`examples`](examples) into n8n, choose your credential in the Tape Chart nodes and publish.

| | Starts | Public address | Ticks it needs |
|---|---|---|---|
| [1. Arrivals today that still owe](examples/01-arrivals-with-debt.json) | every morning | no | Bookings and calendar, Bills and payments, Notifies the staff |
| [2. Late cancellation](examples/02-late-cancellation.json) | on the event | yes | Bookings and calendar, Hears at once when something happens, Notifies the staff |
| [3. Money returned](examples/03-refund.json) | on the event | yes | Bookings and calendar, Bills and payments, Hears at once when something happens, Notifies the staff |
| [4. Large debt in the house](examples/04-large-debt-in-house.json) | every evening | no | Bookings and calendar, Bills and payments, Notifies the staff |
| [5. Weak days ahead](examples/05-weak-days.json) | every Monday | no | Bookings and calendar, Notifies the staff |
| [6. Large new reservation](examples/06-large-new-reservation.json) | on the event | yes | Bookings and calendar, Bills and payments, Hears at once when something happens, Notifies the staff |
| [7. Daily check for missed changes](examples/07-daily-reconcile.json) | every night | no | Bookings and calendar |

All of these ticks are on when a hotel connection is made.

The first six end with *Staff > Notify*: choose there who gets the message. It needs a newer PMS. Until then replace that node with email or chat.

## Development

Node.js 22 or newer.

```bash
npm ci
npm run lint
npm run build
npm test
npm run dev            # n8n with these nodes on http://localhost:5678
npm run check:api      # every API operation is in the node or left out with a reason
npm run check:secrets
```

`npm run check:api -- openapi.json` also compares the list with a real PMS; the file is what `GET /api/v1/openapi.json` answers. Which operation is where, and why some are out, is in [`test/api-coverage.json`](test/api-coverage.json).

To load the built package into your own self-hosted n8n: `npm pack`, then `npm install <the file>` inside `~/.n8n/nodes`, set `N8N_UNVERIFIED_PACKAGES_ENABLED=true` and restart n8n.

There are no runtime dependencies. All test data is made up. Never put real codes, addresses, guests or exported workflows with IDs into an issue or a pull request.

## License

[MIT](LICENSE)
