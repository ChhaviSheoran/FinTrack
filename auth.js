function checkAuth(isProtectedPage) {
    const user = localStorage.getItem('user');
    if (isProtectedPage && !user) {
        window.location.replace('login.html');
    } else if (!isProtectedPage && user) {
        window.location.replace('index.html');
    }
}

function registerUser(username, password, currency = '$') {
    let users = JSON.parse(localStorage.getItem('registeredUsers')) || [];
    const exists = users.some(u => u.username === username);
    if (exists) {
        return { success: false, message: "Username already exists! Please choose another." };
    }
    users.push({ username, password, currency });
    localStorage.setItem('registeredUsers', JSON.stringify(users));
    return { success: true, message: "Registration successful! You can now log in." };
}

function loginUser(username, password) {
    let users = JSON.parse(localStorage.getItem('registeredUsers')) || [];
    const userRecord = users.find(u => u.username === username);

    if (!userRecord) {
        return { success: false, code: 'not_registered', message: "You are not registered. Please create an account first." };
    }
    if (userRecord.password !== password) {
        return { success: false, code: 'wrong_password', message: "Wrong password. Please try again." };
    }
    const sessionUser = { username: userRecord.username, currency: userRecord.currency };
    localStorage.setItem('user', JSON.stringify(sessionUser));
    return { success: true, message: "Login successful!" };
}

function logoutUser() {
    localStorage.removeItem('user');
    window.location.replace('login.html');
}
