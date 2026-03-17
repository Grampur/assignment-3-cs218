================================COPY OF ASSIGNMENT 2, RENAMED TO ASSIGNMENT 3================================


Assignment 2 - CS218

This is a Node.js and Express REST API that handles order creation with idempotency built in.

The EC2 instance is a t3.micro running Ubuntu Server 24.04 LTS. The public IP is 52.15.169.214 and the app runs on port 3000.

For the security group I opened the following inbound rules:
- Port 22 for SSH so I can connect to the instance
- Port 80 for HTTP
- Port 443 for HTTPS 
- Port 3000 for the app itself (Custom TCP, source 0.0.0.0/0)

Port 22, 80, and 443 were already configured but I added 3000

To deploy and run the application:

First SSH into the instance with the key pair you downloaded when setting it up:
ssh -i /path/to/assignment-2-key.pem ubuntu@52.15.169.214

If Node.js isnt already on the instance you'll need to install it:
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs

To get the code onto the server, run this from your local machine in Git Bash (adjust the path to wherever your project folder is):
scp -i /c/Users/Admin/Downloads/assignment-2-key.pem -r /c/Users/Admin/Desktop/assignment-2-cs218 ubuntu@52.15.169.214:~/assignment-2-cs218

Once thats done, go into the project folder and install the dependencies:
cd assignment-2-cs218
npm install

Then just start the server:
npm run dev

It will automatically create the SQLite database and all the tables on first run so you dont need to set anything up manually.

To test everything is working, here are the curl commands I used. I added the -i flag to each one so you can see the actual HTTP status code in the response, but you can leave it out if you just want the JSON.

Step 1 - create an order:
curl -i -X POST http://52.15.169.214:3000/orders -H "Content-Type: application/json" -H "Idempotency-Key: test-123" -d "{\"customer_id\":\"cust1\",\"item_id\":\"item1\",\"quantity\":1}"
You should get a 201 back with an order_id and status created. Copy the order_id because you'll need it for step 6.

Step 2 - run the exact same command again to test that idempotency is working:
curl -i -X POST http://52.15.169.214:3000/orders -H "Content-Type: application/json" -H "Idempotency-Key: test-123" -d "{\"customer_id\":\"cust1\",\"item_id\":\"item1\",\"quantity\":1}"
You should get the exact same 201 back with the same order_id. Nothing new gets written to the database.

Step 3 - use the same idempotency key but with a different quantity to test the conflict case:
curl -i -X POST http://52.15.169.214:3000/orders -H "Content-Type: application/json" -H "Idempotency-Key: test-123" -d "{\"customer_id\":\"cust1\",\"item_id\":\"item1\",\"quantity\":5}"
This should come back with a 409 Conflict because the key was already used with different data.

Step 4 - simulate what happens when the server commits to the database but the response never makes it back to the client:
curl -i -X POST http://52.15.169.214:3000/orders -H "Content-Type: application/json" -H "Idempotency-Key: test-fail-1" -H "X-Debug-Fail-After-Commit: true" -d "{\"customer_id\":\"cust2\",\"item_id\":\"item2\",\"quantity\":1}"
The connection will drop and you wont get a response. But the order was already written to the database before that happened.

Step 5 - retry that same request without the debug header to show the system recovers correctly:
curl -i -X POST http://52.15.169.214:3000/orders -H "Content-Type: application/json" -H "Idempotency-Key: test-fail-1" -d "{\"customer_id\":\"cust2\",\"item_id\":\"item2\",\"quantity\":1}"
You should get a 201 back. If you check the database there will only be one order and one ledger entry for this key, not two.

Step 6 - look up the order from step 1 using the order_id you saved:
curl -i http://52.15.169.214:3000/orders/<order-id>
You should get a 200 back with the full order details and the ledger entry attached to it.

EXTRAS:
To check the logs of server:
pm2 logs assignment-2-cs218

