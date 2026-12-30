# AW Delivery GPS Fleet Setup

## Architecture

AW Delivery keeps physical motorcycles separate from customer-facing rider-bike pricing options.

- MongoDB `FleetBike` records own the physical fleet identity and tenant assignment.
- GPS hardware reports directly to a self-hosted Traccar server using its supported device protocol.
- The Express API provisions the tracker by IMEI and proxies the latest Traccar device/position data to tenant-scoped admin routes.
- The Next.js admin app displays fleet records and refreshes GPS status every 20 seconds.

## Required backend environment

Set these secrets on the AW API deployment (never in the browser):

- `TRACCAR_URL`: HTTPS base URL of the AW-owned Traccar server, without a trailing slash.
- `TRACCAR_API_TOKEN`: Traccar API token with permission to manage devices and read positions.

The API expects Traccar REST endpoints under `/api`, and uses Bearer-token authentication.

## Hardware procurement requirements

Do not order a bulk fleet until a sample unit has been tested end-to-end. Require the seller to confirm:

1. 4G LTE support suitable for Nigerian mobile networks, with fallback if available.
2. A documented protocol supported by the deployed Traccar version (for example Concox GT06 or Teltonika).
3. IMEI identity, ignition input if required, internal backup battery and tamper/power-cut alerts if required.
4. SIM ownership, APN configuration, data plan, installation and warranty terms.
5. Ability to configure the device's server hostname/IP, protocol port and reporting interval.

A device merely advertised as "GPS tracker" is not sufficient. Confirm the exact model and firmware against Traccar's supported-device list and test a sample first.

## Network and device onboarding

- Give the Traccar server a stable public hostname and TLS-protected REST endpoint.
- Open only the tracker protocol TCP/UDP port required by the selected model (GT06 commonly uses TCP 5023; confirm the exact protocol and server configuration).
- Configure each tracker with the correct SIM APN, server hostname/IP, protocol port, timezone and reporting interval.
- Add the device using its IMEI as `uniqueId`.
- Register the motorcycle in AW Fleet Management using the same IMEI.
- Confirm that the first position appears before the bike is dispatched.

## Current implementation boundaries

- The fleet API and admin UI are tenant-scoped.
- Fleet deactivation is soft; it preserves the bike and tracker history.
- The live endpoint exposes only device IDs linked to bikes in the selected tenant.
- GPS availability depends on hardware, SIM/data service, network coverage and Traccar configuration.
- Trip analytics, geofence/event notifications, maintenance scheduling, theft workflows and remote immobilisation are follow-on work. Remote engine cut-off must not be enabled without a compatible device/relay, professional installation, safety review and explicit authorization.
