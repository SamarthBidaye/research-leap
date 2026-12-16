function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

export function distanceInMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return 6371000 * c;
}

export function bearingDegrees(lat1, lng1, lat2, lng2) {
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const dLng = toRadians(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLng);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function angleDifference(targetDeg, currentDeg) {
  let diff = (targetDeg - currentDeg) % 360;
  if (diff > 180) {
    diff = diff - 360;
  }
  if (diff < -180) {
    diff = diff + 360;
  }
  return diff;
}

export function getCompassHeading(event) {
  if (typeof event.webkitCompassHeading === "number") {
    return event.webkitCompassHeading;
  }
  if (event.alpha === null || event.alpha === undefined) {
    return null;
  }
  // Convert W3C alpha, beta, gamma to the direction the rear camera faces.
  const a = toRadians(event.alpha);
  const b = toRadians(event.beta || 0);
  const g = toRadians(event.gamma || 0);
  const rA = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
  const rB = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
  let heading = (Math.atan2(rA, rB) * 180) / Math.PI;
  if (heading < 0) {
    heading = heading + 360;
  }
  return heading;
}
