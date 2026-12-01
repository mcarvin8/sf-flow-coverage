@IsTest
private class FlowcovFixtureTest {
    // Runs Flowcov_Account_Partial down its Banking path only, and Flowcov_Contact_Full in full.
    // Nothing creates a case, so Flowcov_Case_Untested stays uncovered.
    @IsTest
    static void runsTheAccountAndContactFlows() {
        Account account = new Account(Name = 'Flowcov', Industry = 'Banking');
        insert account;
        Contact contact = new Contact(LastName = 'Flowcov', AccountId = account.Id);
        insert contact;

        Assert.areEqual('flowcov banking', [SELECT Description FROM Account WHERE Id = :account.Id].Description);
        Assert.areEqual('flowcov contact', [SELECT Description FROM Contact WHERE Id = :contact.Id].Description);
    }
}
