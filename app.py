from flask import Flask, render_template, request, jsonify, redirect, url_for, flash, session
from pymongo import MongoClient
from bson import ObjectId
from datetime import datetime, date

client = MongoClient("mongodb://localhost:27017/")
db = client["demo_project"]
users = db["users"]
tasks = db["tasks"]

app = Flask(__name__)
app.secret_key = "a_very_secret_and_secure_key_12345"

# Route Protection Decorator / Helper
def is_logged_in():
    return "user_id" in session

@app.route("/")
def index():
    if is_logged_in():
        return redirect(url_for("dashboard"))
    return redirect(url_for("login"))

@app.route("/register", methods=["GET", "POST"])
def register():
    if is_logged_in():
        return redirect(url_for("dashboard"))
        
    if request.method == "POST":
        # Supports both AJAX (JSON) and standard Form submission
        if request.is_json:
            data = request.json
        else:
            data = request.form

        firstname = data.get("firstname")
        lastname = data.get("lastname")
        phonenumber = data.get("phonenumber")
        email = data.get("emailid")
        password = data.get("password")

        if not email or not password or not firstname:
            return jsonify({"message": "Required fields are missing.", "status": "error"}), 400

        # Check if the email already exists
        if users.find_one({"email": email}):
            return jsonify({"message": "Email already exists. Please choose a different one.", "status": "error"}), 409

        # Insert the new user into the database
        users.insert_one({
            "firstname": firstname,
            "lastname": lastname,
            "phonenumber": phonenumber,
            "email": email,
            "password": password
        })
        return jsonify({"message": "Registration successful! You can now log in.", "status": "success"}), 201

    return render_template("register.html")

@app.route("/login", methods=["GET", "POST"])
def login():
    if is_logged_in():
        return redirect(url_for("dashboard"))

    if request.method == "POST":
        if request.is_json:
            data = request.json
            username = data.get("username")
            password = data.get("password")
        else:
            username = request.form.get("username")
            password = request.form.get("password")

        user = users.find_one({"email": username})
        if user and user["password"] == password:
            session["user_id"] = str(user["_id"])
            session["username"] = f"{user['firstname']} {user['lastname']}"
            session["email"] = user["email"]
            
            if request.is_json:
                return jsonify({"message": "Login successful!", "status": "success"})
            flash("Logged in successfully!", "success")
            return redirect(url_for("dashboard"))
        else:
            if request.is_json:
                return jsonify({"message": "Invalid email or password.", "status": "error"}), 401
            flash("Invalid email or password.", "error")
            return render_template("index.html")

    return render_template("index.html")

@app.route("/logout")
def logout():
    session.clear()
    flash("You have been logged out.", "success")
    return redirect(url_for("login"))

@app.route("/dashboard")
def dashboard():
    if not is_logged_in():
        flash("Please log in to access the dashboard.", "info")
        return redirect(url_for("login"))
    return render_template("dashboard.html", username=session.get("username"))

# ==================== TASK API ENDPOINTS ====================

@app.route("/api/tasks", methods=["GET"])
def get_tasks():
    if not is_logged_in():
        return jsonify({"error": "Unauthorized"}), 401

    status = request.args.get("status")  # 'all', 'pending', 'completed'
    priority = request.args.get("priority")  # 'all', 'low', 'medium', 'high'
    category = request.args.get("category")  # 'all' or specific name
    time_filter = request.args.get("time_filter")  # 'all', 'today', 'upcoming', 'overdue'
    search_query = request.args.get("q", "")

    query = {"user_id": ObjectId(session["user_id"])}

    if status and status != "all":
        query["status"] = status
    if priority and priority != "all":
        query["priority"] = priority
    if category and category != "all":
        query["category"] = category

    today_str = date.today().strftime("%Y-%m-%d")

    if time_filter == "today":
        query["due_date"] = today_str
    elif time_filter == "upcoming":
        query["due_date"] = {"$gt": today_str}
    elif time_filter == "overdue":
        query["due_date"] = {"$lt": today_str, "$ne": ""}
        query["status"] = "pending"

    if search_query:
        query["$or"] = [
            {"title": {"$regex": search_query, "$options": "i"}},
            {"description": {"$regex": search_query, "$options": "i"}},
            {"tags": {"$regex": search_query, "$options": "i"}},
            {"category": {"$regex": search_query, "$options": "i"}}
        ]

    user_tasks = list(tasks.find(query).sort([("status", 1), ("due_date", 1), ("created_at", -1)]))
    for t in user_tasks:
        t["_id"] = str(t["_id"])
        t["user_id"] = str(t["user_id"])
        
    return jsonify(user_tasks)

@app.route("/api/tasks", methods=["POST"])
def new_task():
    if not is_logged_in():
        return jsonify({"error": "Unauthorized"}), 401

    data = request.json or {}
    title = data.get("title")
    if not title:
        return jsonify({"error": "Title is required"}), 400

    new_task = {
        "user_id": ObjectId(session["user_id"]),
        "title": title,
        "description": data.get("description", ""),
        "category": data.get("category", "General"),
        "due_date": data.get("due_date", ""),
        "priority": data.get("priority", "medium"),
        "tags": [tag.strip() for tag in data.get("tags", []) if tag.strip()],
        "status": "pending",
        "created_at": datetime.utcnow().isoformat(),
        "updated_at": datetime.utcnow().isoformat()
    }

    res = tasks.insert_one(new_task)
    new_task["_id"] = str(res.inserted_id)
    new_task["user_id"] = str(new_task["user_id"])

    return jsonify(new_task), 201

@app.route("/api/tasks/<task_id>", methods=["PUT"])
def update_task(task_id):
    if not is_logged_in():
        return jsonify({"error": "Unauthorized"}), 401

    data = request.json or {}
    update_data = {}

    fields = ["title", "description", "category", "due_date", "priority", "tags", "status"]
    for field in fields:
        if field in data:
            if field == "tags":
                update_data[field] = [tag.strip() for tag in data[field] if tag.strip()]
            else:
                update_data[field] = data[field]

    if update_data:
        update_data["updated_at"] = datetime.utcnow().isoformat()
        res = tasks.update_one(
            {"_id": ObjectId(task_id), "user_id": ObjectId(session["user_id"])},
            {"$set": update_data}
        )
        if res.matched_count == 0:
            return jsonify({"error": "Task not found or access denied"}), 404

    updated_task = tasks.find_one({"_id": ObjectId(task_id), "user_id": ObjectId(session["user_id"])})
    if updated_task:
        updated_task["_id"] = str(updated_task["_id"])
        updated_task["user_id"] = str(updated_task["user_id"])
        return jsonify(updated_task)
        
    return jsonify({"error": "Task not found"}), 404

@app.route("/api/tasks/<task_id>", methods=["DELETE"])
def delete_task(task_id):
    if not is_logged_in():
        return jsonify({"error": "Unauthorized"}), 401

    res = tasks.delete_one({"_id": ObjectId(task_id), "user_id": ObjectId(session["user_id"])})
    if res.deleted_count > 0:
        return jsonify({"success": True})
        
    return jsonify({"error": "Task not found"}), 404

@app.route("/api/stats", methods=["GET"])
def get_stats():
    if not is_logged_in():
        return jsonify({"error": "Unauthorized"}), 401

    user_id = ObjectId(session["user_id"])
    today_str = date.today().strftime("%Y-%m-%d")

    total = tasks.count_documents({"user_id": user_id})
    completed = tasks.count_documents({"user_id": user_id, "status": "completed"})
    pending = tasks.count_documents({"user_id": user_id, "status": "pending"})
    overdue = tasks.count_documents({"user_id": user_id, "status": "pending", "due_date": {"$lt": today_str, "$ne": ""}})
    due_today = tasks.count_documents({"user_id": user_id, "status": "pending", "due_date": today_str})
    upcoming = tasks.count_documents({"user_id": user_id, "status": "pending", "due_date": {"$gt": today_str}})

    # Categories breakdown
    pipeline = [
        {"$match": {"user_id": user_id}},
        {"$group": {"_id": "$category", "count": {"$sum": 1}}}
    ]
    categories_cursor = tasks.aggregate(pipeline)
    categories = {c["_id"]: c["count"] for c in categories_cursor}

    return jsonify({
        "total": total,
        "completed": completed,
        "pending": pending,
        "overdue": overdue,
        "due_today": due_today,
        "upcoming": upcoming,
        "categories": categories
    })


if __name__ == "__main__":
    app.run(debug=True)

