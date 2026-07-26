const SERVICE_STATE = "Kaduna";

function isKadunaAddress(value) {
  return String(value || "").toLowerCase().includes("kaduna");
}

function serviceAreaErrorMessage() {
  return `Service is currently available only within ${SERVICE_STATE} State.`;
}

module.exports = {
  SERVICE_STATE,
  isKadunaAddress,
  serviceAreaErrorMessage,
};